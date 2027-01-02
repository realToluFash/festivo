import { type Href, router } from 'expo-router';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Anchor, anchorUnder } from '../../components/Summary.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { PageTitleDrawn, useTitleCap } from '../../components/Title.tsx';

import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { openOnceSettled } from '../menuSettles.ts';
import {
  ActionsMenu,
  type BarSaid,
  EmptyState,
  KeyFacts,
  PageGroup,
  PageHeader,
  PageTopBar,
  PatternField,
  Row,
  SectionCard,
  TapRow,
} from './PagePatternParts.tsx';
import { SwitchRow } from './PagePatternSwitch.tsx';
import { titleAway } from './pagePatternFit.ts';
import {
  type Destination,
  KEY_LINE,
  type PatternState,
  SAMPLE_EVENT,
  destinationHref,
  groupsSideBySide,
} from './pagePatternRules.ts';
import { PROPOSED } from './pagePatternTokens.ts';
import { type SavedRow, useClearOfToast } from './useClearOfToast.ts';

/** From the bar to the page's title. */
const PAGE_TOP = tokens.spaceSm;
/** Kept clear under the empty state, so it sits a little above the middle. */
const EMPTY_LIFT = 2 * tokens.space6xl;
const MENU_AFTER_MS = 600;

export interface PagePatternStart {
  state: PatternState;
  menu: boolean;
  title: string;
}

export function pageSide(tablet: boolean): number {
  return tablet ? tokens.space5xl : tokens.spaceXxl;
}

/** On an iPad the bar starts nearer the edge than the page under it. */
export function barSide(tablet: boolean): number {
  return tablet ? tokens.space3xl : tokens.spaceXxl;
}

function open(to: Destination, from?: string): () => void {
  return () => router.push(destinationHref(to, from) as Href);
}

export function PatternPage({
  back,
  here,
  onActions,
  actionsOpen = false,
  actionsRef,
  menu,
  children,
  scrollTo,
  onScrolled,
  fromTop = 0,
  said,
  savedRow = null,
}: {
  back: string;
  /** What the bar's buttons are called, where the page is not in English. */
  said?: BarSaid | undefined;
  /** This page's own name, which Back gives on what the bell opens. */
  here?: string;
  onActions?: (() => void) | undefined;
  actionsOpen?: boolean;
  actionsRef?: RefObject<ViewInstance | null> | undefined;
  menu?: ReactNode;
  children: (side: number, tablet: boolean) => ReactNode;
  scrollTo?: number | undefined;
  onScrolled?: (y: number) => void;
  /** Counts the times the page has something to say at its top. */
  fromTop?: number;
  /** The row just saved, kept clear of the toast that says so. */
  savedRow?: SavedRow | null;
}) {
  const insets = useSafeAreaInsets();
  const tablet = useLayout().kind !== 'phone';
  const side = pageSide(tablet);
  const scroll = useRef<ScrollViewInstance>(null);
  const clear = useClearOfToast(scroll, savedRow);
  const { size } = tablet ? tokens.typeTitleFrame : tokens.typeTitlePage;
  const title = useTitleCap(`pagePattern|${tablet}`, size);

  useEffect(() => {
    if (scrollTo != null && scrollTo > 0)
      scroll.current?.scrollTo({ y: scrollTo, animated: false });
  }, [scrollTo]);
  useEffect(() => {
    if (fromTop > 0) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [fromTop]);

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <PageTopBar
        back={back}
        onBack={goBack}
        onActions={onActions}
        actionsOpen={actionsOpen}
        actionsRef={actionsRef}
        onBell={open('bell', here)}
        said={said}
        side={barSide(tablet)}
      />
      <ScrollView
        ref={scroll}
        onScroll={({ nativeEvent }) => {
          clear.onOffset(nativeEvent.contentOffset.y);
          onScrolled?.(nativeEvent.contentOffset.y);
        }}
        onContentSizeChange={clear.onContentSizeChange}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: side, paddingBottom: insets.bottom + tokens.space6xl },
        ]}
      >
        <PageTitleDrawn.Provider value={title.onDrawn}>
          <TitleCap.Provider value={title.cap}>{children(side, tablet)}</TitleCap.Provider>
        </PageTitleDrawn.Provider>
        {/* A browser tells no content size change for padding. */}
        <View style={{ height: clear.room }} />
      </ScrollView>
      {menu}
    </View>
  );
}

/** A page on the pattern with the sample's three actions behind its …, where the menu names the page once its title has scrolled away. */
export function SampleActionsPage({
  back,
  title,
  startOpen = false,
  scrollTo,
  children,
}: {
  back: string;
  title: string;
  startOpen?: boolean;
  scrollTo?: number | undefined;
  children: (tablet: boolean, onTitleHeight: (height: number) => void) => ReactNode;
}) {
  const actions = useRef<ViewInstance>(null);
  const [menuOpen, setMenuOpen] = useState(startOpen);
  const [at, setAt] = useState<Anchor | null>(null);
  const [away, setAway] = useState(false);
  const titleHeight = useRef(0);

  useEffect(() => {
    if (!menuOpen || at != null) return;
    return openOnceSettled((then) => anchorUnder(actions, then), setAt, MENU_AFTER_MS);
  }, [menuOpen, at]);

  const go = (to: Destination) => open(to, title);

  return (
    <PatternPage
      back={back}
      here={title}
      onActions={() => {
        setMenuOpen(true);
        anchorUnder(actions, setAt);
      }}
      actionsOpen={menuOpen}
      actionsRef={actions}
      scrollTo={scrollTo}
      onScrolled={(y) => setAway(titleAway(y, PAGE_TOP, titleHeight.current))}
      menu={
        <ActionsMenu
          at={menuOpen ? at : null}
          opener={actions}
          heading={away ? title : undefined}
          onClose={() => {
            setAt(null);
            setMenuOpen(false);
          }}
          items={[
            { glyph: 'edit', label: 'Edit', onPress: go('menu-edit'), testID: 'demo.pattern.edit' },
            {
              glyph: 'share',
              label: 'Share',
              onPress: go('menu-share'),
              testID: 'demo.pattern.share',
            },
            {
              glyph: 'copy',
              label: 'Duplicate',
              onPress: go('menu-duplicate'),
              testID: 'demo.pattern.duplicate',
            },
          ]}
        />
      }
    >
      {(_side, tablet) =>
        children(tablet, (height) => {
          titleHeight.current = height;
        })
      }
    </PatternPage>
  );
}

export function PagePatternScreen({ start }: { start: PagePatternStart }) {
  const { kind } = useLayout();
  const [headerEnd, setHeaderEnd] = useState(0);
  const state = start.state;
  const beside = groupsSideBySide(kind, state);
  const tablet = kind !== 'phone';

  const go = (to: Destination) => open(to, start.title);

  const about =
    state === 'populated' ? (
      <PageGroup name="About the event">
        <SectionCard heading="When and where">
          <TapRow
            glyph="calendar"
            label="Date"
            value={SAMPLE_EVENT.date}
            onPress={go('row-date')}
            testID="demo.pattern.rowDate"
          />
          <TapRow
            glyph="clock"
            label="Starts"
            value={SAMPLE_EVENT.starts}
            onPress={go('row-starts')}
            testID="demo.pattern.rowStarts"
          />
          <TapRow
            glyph="pin"
            label="Venue"
            value={SAMPLE_EVENT.venue}
            onPress={go('row-venue')}
            testID="demo.pattern.rowVenue"
          />
        </SectionCard>
        <SectionCard heading="Notes">
          <PatternField label="Note for the team" help="Only your team sees this." />
        </SectionCard>
      </PageGroup>
    ) : (
      <PageGroup name="About the event">
        <SectionCard heading="When and where">
          <Row label="Date" value={SAMPLE_EVENT.date} />
          <Row label="Starts" value={SAMPLE_EVENT.starts} />
          <Row label="Venue" value={SAMPLE_EVENT.venue} />
        </SectionCard>
      </PageGroup>
    );

  const sharing = (
    <PageGroup name="Guests and sharing">
      <SectionCard heading="Guests">
        <TapRow
          glyph="users"
          label="Guest list"
          value="Open"
          onPress={go('row-guests')}
          testID="demo.pattern.rowGuests"
        />
      </SectionCard>
      <SectionCard heading="Sharing">
        <SwitchRow label="Sample setting" />
        <Row label="Page address" value="Not shared yet" />
      </SectionCard>
    </PageGroup>
  );

  return (
    <SampleActionsPage
      back="Demo"
      title={start.title}
      startOpen={start.menu}
      scrollTo={start.menu ? headerEnd + tokens.space4xl : undefined}
    >
      {(_tablet, onTitleHeight) => (
        <View
          style={[
            styles.stack,
            state === 'populated' && styles.underFacts,
            state === 'sparse' && tablet && styles.reading,
            state === 'empty' && styles.emptyPage,
          ]}
        >
          <View
            style={styles.head}
            onLayout={(event) =>
              setHeaderEnd(event.nativeEvent.layout.y + event.nativeEvent.layout.height)
            }
          >
            {state === 'populated' ? (
              <PageHeader
                title={start.title}
                status={SAMPLE_EVENT.status}
                keyLine={KEY_LINE}
                tablet={tablet}
                onTitleHeight={onTitleHeight}
              />
            ) : (
              <PageHeader title={start.title} tablet={tablet} onTitleHeight={onTitleHeight} />
            )}
            {state === 'populated' && (
              <KeyFacts
                facts={[
                  {
                    glyph: 'calendar',
                    label: 'Date',
                    value: SAMPLE_EVENT.dateShort,
                    onPress: go('tile-date'),
                    testID: 'demo.pattern.tileDate',
                  },
                  {
                    glyph: 'clock',
                    label: 'Starts',
                    value: SAMPLE_EVENT.starts,
                    onPress: go('tile-starts'),
                    testID: 'demo.pattern.tileStarts',
                  },
                  {
                    glyph: 'pin',
                    label: 'Venue',
                    value: SAMPLE_EVENT.venue,
                    onPress: go('tile-venue'),
                    testID: 'demo.pattern.tileVenue',
                  },
                ]}
              />
            )}
          </View>
          {state === 'empty' ? (
            <View style={styles.middle}>
              <View style={styles.reading}>
                <EmptyState
                  sentence="Nothing has been added to this page yet."
                  action="Add the first item"
                  onAction={go('empty-add')}
                />
              </View>
            </View>
          ) : state === 'sparse' ? (
            about
          ) : beside ? (
            <View style={styles.columns}>
              <View style={styles.column}>{about}</View>
              <View style={styles.column}>{sharing}</View>
            </View>
          ) : (
            <View style={styles.stack}>
              {about}
              {sharing}
            </View>
          )}
        </View>
      )}
    </SampleActionsPage>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PROPOSED.colorPageGrouped },
  content: { flexGrow: 1, paddingTop: PAGE_TOP },
  stack: { gap: tokens.space3xl },
  underFacts: { gap: tokens.space4xl },
  head: { gap: tokens.spaceXl },
  reading: { width: '100%', maxWidth: PROPOSED.sizeReadingColumn },
  emptyPage: { flexGrow: 1, gap: 0 },
  middle: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: EMPTY_LIFT,
  },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0 },
});
