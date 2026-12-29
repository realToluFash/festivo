import type { ReactNode, Ref } from 'react';
import { type LayoutChangeEvent, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Refreshing } from '../../components/Refreshing.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { CappedWholeWords } from '../../components/Title.tsx';
import { tokens } from '../../theme/tokens.ts';
import { atAccessibilitySizes, titleSize } from '../../layout/textSize.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { AtFirstLine, Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { LOOK } from './GuestListParts.tsx';
import { useListWords } from './GuestListSpeech.tsx';
import { NameWords } from './WholeNames.tsx';

const ROWS = [58, 46, 64, 50, 54] as const;

/** A pull's own spinner, and whether the list is being read again however that began. */
export interface Pull {
  refreshing: boolean;
  onRefresh: () => void;
}

const TITLE_ID = 'demo.guestList.titled';
const EVENT_ID = 'demo.guestList.named';
const REFRESHING_ID = 'demo.guestList.reads';
const END_ID = 'demo.guestList.titleEnd';
/** iOS takes these views once, as the title is first drawn, so each stands whatever it holds. */
const READS = [TITLE_ID, EVENT_ID, REFRESHING_ID, END_ID];

/** Guests, with its event over it, and Refreshing… on its row on an iPad and on a line of its own on a phone, as the app places it. */
export function GuestsTitle({
  phone,
  size,
  refreshing,
  titleRef,
  event,
  onEvent,
  end,
}: {
  phone: boolean;
  size: number;
  refreshing: boolean;
  titleRef: Ref<TextHandle> | undefined;
  event: SampleEvent | null;
  onEvent?: (laid: LayoutChangeEvent) => void;
  end?: ReactNode;
}) {
  const { WORDS, language } = useListWords();
  const scale = useTextScale();
  const grown = phone && atAccessibilitySizes(scale);

  return (
    <View experimental_accessibilityOrder={READS}>
      <View nativeID={EVENT_ID} style={grown && styles.eventGrown}>
        {event != null && (
          <EventNamed
            event={event}
            language={language}
            onLayout={onEvent}
            testID="demo.guestList.event"
          />
        )}
      </View>
      <View style={end != null && styles.titleAndEnd}>
        <View style={phone ? undefined : styles.titleRow}>
          <View nativeID={TITLE_ID} style={phone ? undefined : styles.shrink}>
            {grown ? (
              <CappedWholeWords
                ref={titleRef}
                size={size}
                line={1.2}
                weight="bold"
                accessible
                accessibilityRole="header"
                style={{ color: tokens.colorInk, letterSpacing: size * -0.02 }}
              >
                {WORDS.title}
              </CappedWholeWords>
            ) : (
              <Words
                ref={titleRef}
                size={phone ? size : titleSize(size, scale) / scale}
                line={1.2}
                weight="bold"
                tracking={-0.02}
                accessible
                accessibilityRole="header"
              >
                {WORDS.title}
              </Words>
            )}
          </View>
          <View nativeID={REFRESHING_ID} style={phone && refreshing && styles.refreshingLine}>
            {refreshing && (
              <Refreshing testID="demo.guestList.refreshing" words={WORDS.refreshing} wraps />
            )}
          </View>
        </View>
        <View nativeID={END_ID}>{end}</View>
      </View>
    </View>
  );
}

function Shape({ width, height }: { width: number | `${number}%`; height: number }) {
  return <View style={[styles.shape, { width, height, borderRadius: height / 2 }]} />;
}

/** The title stays, and shapes stand where the totals, the search and the rows will. */
function Loading({ phone }: { phone: boolean }) {
  const { WORDS } = useListWords();
  useReadOut(WORDS.loading);

  return (
    <View accessible accessibilityLabel={WORDS.loading} testID="demo.guestList.loading">
      <View style={styles.totals}>
        <Shape width={phone ? '78%' : 380} height={14} />
        <Shape width={phone ? '100%' : 462} height={8} />
      </View>
      <View style={phone ? styles.controls : styles.controlsAcross}>
        <View style={[styles.shape, styles.field, !phone && styles.fieldAcross]} />
        <View style={[styles.shape, styles.pill]} />
      </View>
      <View style={styles.card}>
        {!phone && <View style={styles.names} />}
        {ROWS.map((width, at) => (
          <View key={width} style={[styles.row, at > 0 && styles.ruled]}>
            <View style={[styles.shape, styles.disc]} />
            {phone ? (
              <View style={styles.bars}>
                <Shape width={`${width}%`} height={14} />
                <Shape width={`${100 - width}%`} height={12} />
              </View>
            ) : (
              <>
                <View style={styles.nameBar}>
                  <Shape width={`${width + 20}%`} height={14} />
                </View>
                <View style={styles.statusBar}>
                  <Shape width={`${width}%`} height={12} />
                </View>
                <View style={styles.rest} />
              </>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** The list's place until it has been read once: loading, or the app's words for a read that failed, with Try again. */
export function NotRead({
  failed,
  phone,
  side,
  foot,
  pull,
  onRetry,
  titleRef,
  event,
}: {
  failed: boolean;
  phone: boolean;
  side: number;
  foot: number;
  pull: Pull;
  onRetry: () => void;
  titleRef: Ref<TextHandle> | undefined;
  event: SampleEvent | null;
}) {
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingHorizontal: side, paddingBottom: foot }]}
      refreshControl={<RefreshControl {...pull} />}
      showsVerticalScrollIndicator={false}
      testID="demo.guestList.notRead"
    >
      <GuestsTitle
        phone={phone}
        size={phone ? 28 : 34}
        refreshing={false}
        titleRef={titleRef}
        event={event}
      />
      {failed ? <Failed onRetry={onRetry} /> : <Loading phone={phone} />}
    </ScrollView>
  );
}

/** The app's FailedBlock in the demo's words: the app's own takes its button from the device's language. */
function Failed({ onRetry }: { onRetry: () => void }) {
  const { WORDS } = useListWords();
  useReadOut(`${WORDS.loadFailed} ${WORDS.loadFailedLine}`);

  return (
    <View style={styles.failed} accessibilityRole="alert">
      <View accessible accessibilityRole="header" accessibilityLabel={WORDS.loadFailed}>
        <NameWords size={18} weight="bold">
          {WORDS.loadFailed}
        </NameWords>
      </View>
      <Words size={15} weight="medium" accessible ink={tokens.colorInkSecondary}>
        {WORDS.loadFailedLine}
      </Words>
      <TextAction label={WORDS.tryAgain} onPress={onRetry} testID="demo.guestList.failed.retry" />
    </View>
  );
}

/** What changed is read when it is chosen; where that fails the list stays as it was, under the app's words. */
export function ChangedFailed({ onRetry }: { onRetry: () => void }) {
  const { WORDS } = useListWords();
  const stacked = useStacked();
  useReadOut(WORDS.changedFailed);

  return (
    <View
      style={styles.changedFailed}
      accessibilityRole="alert"
      testID="demo.guestList.changedFailed"
    >
      <View style={[styles.changedWords, stacked && styles.changedLines]}>
        <AtFirstLine on={stacked} words={14} mark={15}>
          <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.2} />
        </AtFirstLine>
        <Words size={14} weight="medium" accessible style={styles.shrink}>
          {WORDS.changedFailed}
        </Words>
      </View>
      <TextAction
        label={WORDS.tryAgain}
        glyph="refresh"
        onPress={onRetry}
        testID="demo.guestList.changedFailed.retry"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  eventGrown: { paddingBottom: 6 },
  titleAndEnd: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceMd,
  },
  refreshingLine: { flexDirection: 'row', marginVertical: tokens.spaceXs },
  page: { flex: 1, minWidth: 0 },
  content: { paddingTop: tokens.spaceSm },
  shape: { backgroundColor: BOARD.colorHairline },
  totals: { gap: tokens.spaceSm, marginTop: tokens.spaceXs },
  controls: { gap: tokens.spaceSm, marginTop: tokens.spaceXl },
  controlsAcross: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    marginTop: tokens.spaceXl,
  },
  field: { height: 48, borderRadius: 14 },
  fieldAcross: { flex: 1 },
  pill: { width: 124, height: 44, borderRadius: 22 },
  card: {
    marginTop: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  names: {
    height: 44,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: LOOK.tableHead,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
  },
  ruled: { borderTopWidth: 1, borderTopColor: BOARD.colorHairline },
  disc: { width: 36, height: 36, borderRadius: 18 },
  bars: { flex: 1, gap: tokens.spaceSm },
  nameBar: { flex: 22 },
  statusBar: { flex: 16 },
  rest: { flex: 57 },
  failed: { gap: tokens.spaceSm, marginTop: tokens.spaceXl, paddingTop: tokens.spaceXs },
  changedFailed: { alignItems: 'flex-start', gap: tokens.spaceXxs, marginTop: tokens.spaceSm },
  changedWords: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  changedLines: { alignItems: 'flex-start' },
});
