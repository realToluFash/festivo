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
  EmptyState,
  KeyFacts,
  PageGroup,
  PageHeader,
  PageTopBar,
  PatternField,
  Row,
  SectionCard,
  SwitchRow,
  TapRow,
} from './PagePatternParts.tsx';
import {
  type Destination,
  KEY_LINE,
  type PatternState,
  SAMPLE_EVENT,
  destinationHref,
  groupsSideBySide,
} from './pagePatternRules.ts';
import { PROPOSED } from './pagePatternTokens.ts';

const MENU_AFTER_MS = 600;

export interface PagePatternStart {
  state: PatternState;
  menu: boolean;
}

export function pageSide(tablet: boolean): number {
  return tablet ? tokens.space5xl : tokens.spaceXxl;
}

function open(to: Destination): () => void {
  return () => router.push(destinationHref(to) as Href);
}

export function PatternPage({
  back,
  onActions,
  actionsOpen = false,
  actionsRef,
  menu,
  children,
  scrollTo,
  fromTop = 0,
}: {
  back: string;
  onActions?: (() => void) | undefined;
  actionsOpen?: boolean;
  actionsRef?: RefObject<ViewInstance | null> | undefined;
  menu?: ReactNode;
  children: (side: number, tablet: boolean) => ReactNode;
  scrollTo?: number | undefined;
  /** Counts the times the page has something to say at its top. */
  fromTop?: number;
}) {
  const insets = useSafeAreaInsets();
  const tablet = useLayout().kind !== 'phone';
  const side = pageSide(tablet);
  const scroll = useRef<ScrollViewInstance>(null);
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
        onBell={open('bell')}
        side={side}
      />
      <ScrollView
        ref={scroll}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: side, paddingBottom: insets.bottom + tokens.space6xl },
        ]}
      >
        <PageTitleDrawn.Provider value={title.onDrawn}>
          <TitleCap.Provider value={title.cap}>{children(side, tablet)}</TitleCap.Provider>
        </PageTitleDrawn.Provider>
      </ScrollView>
      {menu}
    </View>
  );
}

export function PagePatternScreen({ start }: { start: PagePatternStart }) {
  const { kind } = useLayout();
  const actions = useRef<ViewInstance>(null);
  const [menuOpen, setMenuOpen] = useState(start.menu);
  const [at, setAt] = useState<Anchor | null>(null);
  const [headerEnd, setHeaderEnd] = useState(0);
  const state = start.state;
  const beside = groupsSideBySide(kind, state);
  const tablet = kind !== 'phone';

  useEffect(() => {
    if (!menuOpen || at != null) return;
    return openOnceSettled((then) => anchorUnder(actions, then), setAt, MENU_AFTER_MS);
  }, [menuOpen, at]);

  const closeMenu = () => {
    setAt(null);
    setMenuOpen(false);
  };

  const about =
    state === 'populated' ? (
      <PageGroup name="About the event">
        <SectionCard heading="When and where">
          <TapRow
            glyph="calendar"
            label="Date"
            value={SAMPLE_EVENT.date}
            onPress={open('row-date')}
            testID="demo.pattern.rowDate"
          />
          <TapRow
            glyph="clock"
            label="Starts"
            value={SAMPLE_EVENT.starts}
            onPress={open('row-starts')}
            testID="demo.pattern.rowStarts"
          />
          <TapRow
            glyph="pin"
            label="Venue"
            value={SAMPLE_EVENT.venue}
            onPress={open('row-venue')}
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
          onPress={open('row-guests')}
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
    <PatternPage
      back="Demo"
      onActions={() => {
        setMenuOpen(true);
        anchorUnder(actions, setAt);
      }}
      actionsOpen={menuOpen}
      actionsRef={actions}
      scrollTo={start.menu ? headerEnd + tokens.space3xl : undefined}
      menu={
        <ActionsMenu
          at={menuOpen ? at : null}
          opener={actions}
          onClose={closeMenu}
          items={[
            {
              glyph: 'edit',
              label: 'Edit',
              onPress: open('menu-edit'),
              testID: 'demo.pattern.edit',
            },
            {
              glyph: 'link',
              label: 'Share',
              onPress: open('menu-share'),
              testID: 'demo.pattern.share',
            },
            {
              glyph: 'copy',
              label: 'Duplicate',
              onPress: open('menu-duplicate'),
              testID: 'demo.pattern.duplicate',
            },
          ]}
        />
      }
    >
      {() => (
        <View style={[styles.stack, state !== 'populated' && tablet && styles.reading]}>
          <View
            style={styles.stack}
            onLayout={(event) =>
              setHeaderEnd(event.nativeEvent.layout.y + event.nativeEvent.layout.height)
            }
          >
            {state === 'populated' ? (
              <PageHeader
                title={SAMPLE_EVENT.title}
                status={SAMPLE_EVENT.status}
                keyLine={KEY_LINE}
                tablet={tablet}
              />
            ) : (
              <PageHeader title={SAMPLE_EVENT.title} tablet={tablet} />
            )}
            {state === 'populated' && (
              <KeyFacts
                facts={[
                  {
                    glyph: 'calendar',
                    label: 'Date',
                    value: SAMPLE_EVENT.dateShort,
                    onPress: open('tile-date'),
                    testID: 'demo.pattern.tileDate',
                  },
                  {
                    glyph: 'clock',
                    label: 'Starts',
                    value: SAMPLE_EVENT.starts,
                    onPress: open('tile-starts'),
                    testID: 'demo.pattern.tileStarts',
                  },
                  {
                    glyph: 'pin',
                    label: 'Venue',
                    value: SAMPLE_EVENT.venue,
                    onPress: open('tile-venue'),
                    testID: 'demo.pattern.tileVenue',
                  },
                ]}
              />
            )}
          </View>
          {state === 'empty' ? (
            <EmptyState
              sentence="Nothing has been added to this page yet."
              action="Add the first item"
              onAction={open('empty-add')}
            />
          ) : state === 'sparse' ? (
            about
          ) : beside ? (
            <View style={styles.columns}>
              <View style={styles.column}>{about}</View>
              <View style={styles.column}>{sharing}</View>
            </View>
          ) : (
            <>
              {about}
              {sharing}
            </>
          )}
        </View>
      )}
    </PatternPage>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PROPOSED.colorPageGrouped },
  content: { paddingTop: tokens.space3xl },
  stack: { gap: tokens.space3xl },
  reading: { width: '100%', maxWidth: PROPOSED.sizeReadingColumn },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0 },
});
