import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowOrigin } from '../../components/Screen.tsx';
import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { ScaledWords } from '../../components/Title.tsx';
import { titleWithInkRoom } from '../../components/titleWidth.ts';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PaneBell, useBellInPane } from '../events/EventFrame.tsx';
import { AtFirstLine, BarWords, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { DrawnField } from '../DrawnField.tsx';
import { withColour } from '../coverChoice/coverChoiceWords.ts';
import { CoverThumb } from './CoverArt.tsx';
import { FieldBox, Helper, type KitGlyph, KitMark, LOOK, PillButton } from './CoverEditorKit.tsx';
import { type CropOpeners, NewEventCover, type PartActions } from './CoverPart.tsx';
import { type Cover, type Flow, type SavedCover, coverRowLine } from './coverEditorRules.ts';
import type { CoverWords } from './coverEditorWords.ts';
import { useCoverWords } from './CoverSpeech.tsx';

const TEAL = '#2A9D8F';
const EVENT_NAME = 'Adaeze & Tunde’s wedding';
const ROW_INSET = 38;
const END_SETTLES_MS = 400;
const WIDE_TOP = 8;
const AT_COVER_MS = 1200;

/** What a card of New event is headed by. */
export function Heading({
  glyph,
  title,
  aside,
}: {
  glyph: KitGlyph;
  title: string;
  aside?: string;
}) {
  const stacked = useStacked();

  return (
    <View style={styles.heading}>
      <View style={[styles.headingLine, stacked && styles.headingTop]}>
        <AtFirstLine on={stacked} words={17} line={1.25} mark={28}>
          <View style={styles.tile}>
            <KitMark name={glyph} size={16} ink={tokens.colorInkOnDark} weight={2.2} />
          </View>
        </AtFirstLine>
        <Words
          size={17}
          line={1.25}
          weight="bold"
          accessibilityRole="header"
          accessible
          style={styles.headingWords}
        >
          {titleWithInkRoom(title, Platform.OS)}
        </Words>
      </View>
      {aside != null && (
        <Words size={13} line={1.3} ink={tokens.colorInkSecondary} style={styles.aside} accessible>
          {aside}
        </Words>
      )}
    </View>
  );
}

function PageCard({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

interface RowProps {
  glyph: KitGlyph;
  label: string;
  value?: string;
  help?: string | null;
  trail?: ReactNode;
  first?: boolean;
  /** Null where the reader may not open it. */
  onPress: (() => void) | null;
  ref?: RefObject<ViewInstance | null>;
  testID: string;
}

/** Whole words across the card, drawn smaller only where one is wider than it. */
function Across({ size, ink, children }: { size: number; ink: string; children: string }) {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);

  return (
    <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      <ScaledWords
        size={size}
        scale={fontScale}
        room={room}
        line={1.3}
        accessible={false}
        style={{ color: ink }}
      >
        {children}
      </ScaledWords>
    </View>
  );
}

function Row({ glyph, label, value, help, trail, first = false, onPress, ref, testID }: RowProps) {
  const stacked = useStacked();
  const disc = (
    <View style={styles.disc}>
      <KitMark name={glyph} size={16} ink={tokens.colorAccent} weight={2.2} />
    </View>
  );
  const chevron = onPress != null && (
    <KitMark name="chevron" size={16} ink={tokens.colorInkTertiary} weight={2.2} />
  );

  return (
    <>
      {!first && <View style={styles.rowHair} />}
      <Pressable
        ref={ref}
        onPress={onPress ?? undefined}
        disabled={onPress == null}
        accessible
        style={({ pressed }) => [
          stacked ? styles.rowStacked : styles.row,
          pressed && styles.pressed,
        ]}
        accessibilityRole={onPress == null ? 'text' : 'button'}
        accessibilityLabel={[label, value, help].filter((part) => part != null).join(', ')}
        testID={testID}
      >
        {stacked ? (
          <>
            <View style={styles.rowHead}>
              {disc}
              <View style={styles.rowWords}>
                <Across size={17} ink={tokens.colorInk}>
                  {label}
                </Across>
              </View>
              {trail}
              {chevron}
            </View>
            {value != null && (
              <Across size={17} ink={tokens.colorInkSecondary}>
                {value}
              </Across>
            )}
            {help != null && (
              <Across size={13} ink={tokens.colorInkSecondary}>
                {help}
              </Across>
            )}
          </>
        ) : (
          <>
            {disc}
            <View style={styles.rowWords}>
              <View style={styles.rowLine}>
                <Words size={17} line={1.3}>
                  {label}
                </Words>
                {value != null && (
                  <Words size={17} line={1.3} ink={tokens.colorInkSecondary} style={styles.value}>
                    {value}
                  </Words>
                )}
              </View>
              {help != null && (
                <Words size={13} line={1.3} ink={tokens.colorInkSecondary}>
                  {help}
                </Words>
              )}
            </View>
            {trail}
            {chevron}
          </>
        )}
      </Pressable>
    </>
  );
}

function coverValue(cover: Cover, W: CoverWords): string {
  if (cover.kind === 'colour') return withColour(W, 'rowColour', cover.swatch);

  return cover.kind === 'default' ? W.defaultCover : W.yourPhoto;
}

/** About this event, as the overview's board lays it, with the Cover row as the event has it saved. */
export function AboutPage({
  saved,
  canManage = true,
  wide,
  atEnd,
  confirming,
  foot,
  coverRow,
  onCover,
  onBack,
  onElse,
}: {
  saved: SavedCover;
  /** Without events.manage the Cover row reads and opens nothing. */
  canManage?: boolean;
  wide: boolean;
  atEnd: boolean;
  /** A save has just been confirmed, and the row it changed is the page's last. */
  confirming: boolean;
  /** The height of that confirmation, kept clear under the last row. */
  foot: number;
  coverRow: RefObject<ViewInstance | null>;
  onCover: () => void;
  onBack: () => void;
  onElse: () => void;
}) {
  const W = useCoverWords();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const bellHere = useBellInPane();
  const stacked = useStacked();
  const reveals = confirming && foot > 0 && (!wide || stacked);

  useEffect(() => {
    if (!atEnd) return undefined;
    const later = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: false }),
      END_SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [atEnd]);

  useEffect(() => {
    if (!reveals) return undefined;
    const later = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: false }),
      END_SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [reveals, foot]);

  const whenWhere = (
    <PageCard>
      <Heading glyph="calendar" title="When and where" />
      <Row
        first
        glyph="calendar"
        label="Starts"
        value="Thu 5 Nov, 18:00"
        onPress={onElse}
        testID="demo.coverEditor.about.starts"
      />
      <Row
        glyph="calendar"
        label="Ends"
        value="Sat 7 Nov, 15:00"
        onPress={onElse}
        testID="demo.coverEditor.about.ends"
      />
      <Row
        glyph="globe"
        label="Time zone"
        value="London (UTC+00:00)"
        onPress={onElse}
        testID="demo.coverEditor.about.zone"
      />
      <Row
        glyph="pin"
        label="Venue"
        value="The Ashcombe Rooms"
        help="14 Wrenfield Square, London W1"
        onPress={onElse}
        testID="demo.coverEditor.about.venue"
      />
      <Row glyph="out" label="Open in maps" onPress={onElse} testID="demo.coverEditor.about.maps" />
    </PageCard>
  );
  const details = (
    <PageCard>
      <Heading glyph="info" title="Details" />
      <Row
        first
        glyph="clock"
        label="Reply by"
        value="Wed 4 Nov"
        help="Replies close at 23:59, London time."
        onPress={onElse}
        testID="demo.coverEditor.about.replyBy"
      />
      <Row
        glyph="calendar"
        label="Type"
        value="Wedding"
        onPress={onElse}
        testID="demo.coverEditor.about.type"
      />
      <Row
        glyph="coin"
        label="Currency"
        value="British Pound (GBP)"
        onPress={onElse}
        testID="demo.coverEditor.about.currency"
      />
    </PageCard>
  );
  const coverLine = coverRowLine(saved);
  const nameCover = (
    <PageCard>
      <Heading glyph="camera" title="Name and cover" />
      <Row
        first
        glyph="edit"
        label="Event name"
        value={EVENT_NAME}
        onPress={onElse}
        testID="demo.coverEditor.about.name"
      />
      <Row
        ref={coverRow}
        glyph="photo"
        label="Cover"
        value={coverValue(saved.cover, W)}
        help={coverLine && W[coverLine]}
        trail={<CoverThumb cover={saved.cover} />}
        onPress={canManage ? onCover : null}
        testID="demo.coverEditor.about.cover"
      />
    </PageCard>
  );
  const title = (
    <Words
      size={28}
      line={1.15}
      weight="bold"
      tracking={-0.02}
      accessibilityRole="header"
      accessible
    >
      About this event
    </Words>
  );

  if (!wide)
    return (
      <ScrollView
        ref={scroll}
        style={styles.grow}
        contentContainerStyle={[
          styles.phonePage,
          {
            paddingBottom:
              tabBarFoot(insets.bottom) +
              PHONE_TAB_BAR +
              Math.max(76, foot + tokens.spaceLg + tokens.spaceSm),
          },
        ]}
        showsVerticalScrollIndicator={false}
        testID="demo.coverEditor.about"
      >
        {title}
        {whenWhere}
        {details}
        {nameCover}
      </ScrollView>
    );

  return (
    <ScrollView
      ref={scroll}
      style={styles.grow}
      contentContainerStyle={[
        styles.widePage,
        stacked && {
          paddingBottom: Math.max(insets.bottom, tokens.space3xl) + foot + tokens.spaceLg,
        },
      ]}
      showsVerticalScrollIndicator={false}
      testID="demo.coverEditor.about"
    >
      <View style={styles.wideTop}>
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Back to event"
          testID="demo.coverEditor.about.back"
        >
          <KitMark name="back" size={16} ink={tokens.colorInk} weight={2.4} />
          <Words size={15} line={1.2} weight="semibold">
            Back to event
          </Words>
        </Pressable>
        {bellHere && <PaneBell />}
      </View>
      {title}
      <View style={styles.columns}>
        <View style={styles.column}>{whenWhere}</View>
        <View style={styles.column}>
          {details}
          {nameCover}
        </View>
      </View>
    </ScrollView>
  );
}

function Required() {
  return (
    <View style={styles.required}>
      <Words size={12} line={1.2} weight="semibold" ink={tokens.colorInkSecondary}>
        Required
      </Words>
    </View>
  );
}

function Label({ children, required = false }: { children: string; required?: boolean }) {
  return (
    <View style={styles.label}>
      <Words size={15} line={1.3} weight="semibold">
        {children}
      </Words>
      {required && <Required />}
    </View>
  );
}

function Typed({
  label,
  required = false,
  start,
  rows = 1,
  help,
  most,
  testID,
}: {
  label: string;
  required?: boolean;
  start: string;
  rows?: number;
  help?: string;
  most?: number;
  testID: string;
}) {
  const [value, setValue] = useState(start);

  return (
    <View style={styles.field}>
      <FieldBox>
        <Label required={required}>{label}</Label>
        <DrawnField
          across={12}
          value={value}
          onChangeText={setValue}
          multiline={rows > 1}
          maxLength={most}
          accessibilityLabel={label}
          style={rows > 1 && { minHeight: rows * 22 + 26, textAlignVertical: 'top' }}
          testID={testID}
        />
      </FieldBox>
      {most != null && (
        <Words
          size={13}
          line={1.4}
          ink={tokens.colorInkSecondary}
          figures
          accessible
          style={styles.counter}
        >
          {`${[...value].length} of ${most} characters`}
        </Words>
      )}
      {help != null && <Helper>{help}</Helper>}
    </View>
  );
}

function Picked({
  value,
  glyph,
  across,
  onPress,
  label,
}: {
  value: string;
  glyph: KitGlyph;
  across?: number;
  onPress: () => void;
  label: string;
}) {
  const stacked = useStacked();

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.box,
        styles.picked,
        !stacked && (across == null ? styles.shrink : { width: across }),
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
    >
      <Words size={17} line={1.3} numberOfLines={stacked ? undefined : 1} style={styles.shrink}>
        {value}
      </Words>
      <KitMark name={glyph} size={18} ink={tokens.colorInkSecondary} weight={2} />
    </Pressable>
  );
}

function Moment({
  label,
  day,
  time,
  onPress,
}: {
  label: string;
  day: string;
  time: string;
  onPress: () => void;
}) {
  const stacked = useStacked();

  return (
    <View style={styles.field}>
      <Label required>{label}</Label>
      <View style={[styles.moment, stacked && styles.momentStacked]}>
        <Picked value={day} glyph="calendar" onPress={onPress} label={`${label}, day`} />
        <Picked value={time} glyph="clock" across={96} onPress={onPress} label={`${label}, time`} />
      </View>
    </View>
  );
}

function Host({ name, onElse, testID }: { name: string; onElse: () => void; testID: string }) {
  const [value, setValue] = useState(name);

  return (
    <View style={styles.host}>
      <View style={styles.hostGrip}>
        <KitMark name="grip" size={18} ink={tokens.colorInkSecondary} weight={2} />
      </View>
      <View style={styles.shrink}>
        <FieldBox>
          <Label required>Host’s name</Label>
          <DrawnField
            across={12}
            value={value}
            onChangeText={setValue}
            accessibilityLabel="Host’s name"
            testID={testID}
          />
        </FieldBox>
      </View>
      <Pressable
        onPress={onElse}
        style={styles.hostRemove}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${value}`}
      >
        <KitMark name="minusRound" size={22} ink={tokens.colorInkSecondary} weight={1.8} />
      </Pressable>
    </View>
  );
}

/** New event as the event forms board draws it. What is typed stays through the editor; its pickers stand still. */
export function NewEventForm({
  flow,
  actions,
  wide,
  inset,
  onCancel,
  onElse,
  chooseRef,
  adjustRef,
}: CropOpeners & {
  flow: Flow;
  actions: PartActions;
  wide: boolean;
  /** False where the frame around the form already clears the status bar, as an iPad on its side. */
  inset: boolean;
  onCancel: () => void;
  onElse: () => void;
}) {
  const W = useCoverWords();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const keysUp = useKeysUp();
  const page = useRef<ViewInstance>(null);
  const [pageTop, setPageTop] = useState(0);
  const { resized, scrolled, touched, dragged, glided } = useFocusedFieldInSight(
    scroll,
    offset,
    origin,
  );
  const went = useRef(false);
  const [seen, setSeen] = useState(0);
  const [card, setCard] = useState<{ y: number; tall: number } | null>(null);
  const { pending } = flow;

  useLayoutEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  // The form opens at its Cover photo card, and comes back to it with each new crop: the card grows with the crop, so its place is read until it has settled.
  useEffect(() => {
    went.current = false;
    const later = setTimeout(() => {
      went.current = true;
    }, AT_COVER_MS);

    return () => clearTimeout(later);
  }, [pending]);

  useEffect(() => {
    if (went.current || seen === 0 || card == null) return;
    const whole = card.y + card.tall + 24 - seen;
    scroll.current?.scrollTo({
      y: wide ? Math.max(0, Math.min(card.y - 8, whole)) : card.y - 8,
      animated: false,
    });
  }, [seen, card, wide, pending]);

  const about = (
    <PageCard>
      <Heading glyph="info" title="About the event" />
      <Typed
        label="Event name"
        required
        start={EVENT_NAME}
        most={120}
        testID="demo.coverEditor.form.name"
      />
      <View style={styles.field}>
        <Label required>Type</Label>
        <Picked value="Wedding" glyph="down" onPress={onElse} label="Type" />
      </View>
    </PageCard>
  );
  const when = (
    <PageCard>
      <Heading glyph="calendar" title="When" aside="Times in London" />
      <Moment label="Starts" day="Thu 5 Nov 2026" time="18:00" onPress={onElse} />
      <Moment label="Ends" day="Sat 7 Nov 2026" time="15:00" onPress={onElse} />
      <View style={styles.underField}>
        <Helper>An event can run past midnight. Choose the day it ends.</Helper>
      </View>
    </PageCard>
  );
  const venue = (
    <PageCard>
      <Heading glyph="pin" title="Venue" />
      <Typed label="Venue name" start="The Ashcombe Rooms" testID="demo.coverEditor.form.venue" />
      <Typed
        label="Address"
        start="14 Wrenfield Square, London W1"
        help="Type at least 3 characters to see suggestions. You can also type any address."
        testID="demo.coverEditor.form.address"
      />
      <Typed
        label="Arrival note"
        start="Use the garden gate on Wrenfield Square. Doors open at 17:30."
        rows={4}
        help="How to find the entrance, where to park, when the doors open. Every guest sees this on their page."
        testID="demo.coverEditor.form.note"
      />
    </PageCard>
  );
  const hosts = (
    <PageCard>
      <Heading glyph="people" title="Hosted by" />
      <View style={styles.underHeading}>
        <Helper>
          Guests read these names on their invitation and their page, in this order. Write them the
          way you want guests to see them.
        </Helper>
      </View>
      <Host name="Adaeze Obi" onElse={onElse} testID="demo.coverEditor.form.host1" />
      <View style={styles.hair} />
      <Host name="Tunde Bakare" onElse={onElse} testID="demo.coverEditor.form.host2" />
      <View style={styles.hair} />
      <Pressable
        onPress={onElse}
        style={styles.addHost}
        accessibilityRole="button"
        accessibilityLabel="Add a host"
      >
        <KitMark name="plus" size={18} ink={tokens.colorAccent} weight={2.4} />
        <Words size={16} line={1.2} weight="semibold" ink={tokens.colorAccent}>
          Add a host
        </Words>
      </Pressable>
    </PageCard>
  );
  const cover = (
    <View
      onLayout={({ nativeEvent: { layout } }) =>
        setCard({ y: layout.y + (wide ? WIDE_TOP : 0), tall: layout.height })
      }
    >
      <PageCard>
        <Heading glyph="photo" title={W.title} />
        <NewEventCover flow={flow} actions={actions} chooseRef={chooseRef} adjustRef={adjustRef} />
      </PageCard>
    </View>
  );
  const zone = (
    <PageCard>
      <Heading glyph="globe" title="Time zone and currency" />
      <View style={styles.field}>
        <Label>Time zone</Label>
        <Picked value="London (UTC+00:00)" glyph="down" onPress={onElse} label="Time zone" />
        <Helper>Times in London</Helper>
      </View>
      <View style={styles.field}>
        <Label required>Currency</Label>
        <Picked value="British Pound (GBP)" glyph="down" onPress={onElse} label="Currency" />
        <Helper>Filled in from Ire Events’s settings.</Helper>
      </View>
    </PageCard>
  );

  return (
    <View
      ref={page}
      style={styles.form}
      onLayout={() => page.current?.measureInWindow((_x, y) => setPageTop(y - windowOrigin))}
    >
      <KeyboardAvoidingView
        style={[styles.grow, { paddingTop: inset ? insets.top : 0 }]}
        behavior="padding"
        keyboardVerticalOffset={pageTop}
      >
        <View style={[styles.bar, wide && styles.barWide]}>
          <View style={styles.barTitle} pointerEvents="none">
            <BarWords size={17} weight="bold" accessibilityRole="header" accessible>
              New event
            </BarWords>
          </View>
          <Pressable
            onPress={onCancel}
            style={({ pressed }) => [styles.barCancel, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={W.cancel}
            testID="demo.coverEditor.form.cancel"
          >
            <BarWords size={17} ink={tokens.colorAccent}>
              {W.cancel}
            </BarWords>
          </Pressable>
        </View>
        <ScrollView
          ref={scroll}
          style={styles.grow}
          onLayout={(event) => {
            if (!keysUp) setSeen(event.nativeEvent.layout.height);
            resized();
          }}
          scrollEventThrottle={16}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y;
            scrolled();
          }}
          onTouchStart={() => touched(true)}
          onTouchEnd={() => touched(false)}
          onTouchCancel={() => touched(false)}
          onScrollBeginDrag={() => dragged(true)}
          onScrollEndDrag={() => dragged(false)}
          onMomentumScrollBegin={() => glided(true)}
          onMomentumScrollEnd={() => glided(false)}
          contentContainerStyle={wide ? styles.formWide : styles.formPhone}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          testID="demo.coverEditor.form"
        >
          {wide ? (
            <View style={styles.columns}>
              <View style={styles.column}>
                {about}
                {when}
                {venue}
              </View>
              <View style={styles.column}>
                {hosts}
                {cover}
                {zone}
              </View>
            </View>
          ) : (
            <>
              {about}
              {when}
              {venue}
              {hosts}
              {cover}
              {zone}
            </>
          )}
        </ScrollView>
        <View
          style={[
            styles.foot,
            wide && styles.footWide,
            { paddingBottom: (keysUp ? 8 : Math.max(insets.bottom, 12)) + 4 },
          ]}
        >
          <View style={wide && styles.create}>
            <PillButton
              label="Create event"
              kind="primary"
              wide
              onPress={onElse}
              testID="demo.coverEditor.form.create"
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  phonePage: { gap: 16, paddingTop: 8, paddingHorizontal: 20 },
  widePage: { gap: 12, paddingTop: 8, paddingHorizontal: 32, paddingBottom: 40 },
  wideTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24, marginTop: 4 },
  column: { flex: 1, minWidth: 0, gap: 16 },
  backPill: {
    minHeight: 44,
    flexShrink: 1,
    paddingVertical: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  card: {
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 6,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 6,
  },
  headingLine: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingTop: { alignItems: 'flex-start' },
  headingWords: { flexShrink: 1, minWidth: 0 },
  tile: {
    width: 28,
    height: 28,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: TEAL,
    backgroundImage:
      'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 52%, rgba(13,13,18,0.08) 100%)',
  },
  aside: { marginLeft: 'auto' },
  row: { minHeight: 51, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rowStacked: { minHeight: 51, gap: 4, paddingVertical: 10 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowHair: { height: 1, marginLeft: ROW_INSET, backgroundColor: LOOK.hair },
  disc: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: tokens.colorAccentTint,
  },
  rowWords: { flex: 1, minWidth: 0 },
  rowLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6 },
  value: { marginLeft: 'auto', textAlign: 'right' },
  form: { flex: 1, backgroundColor: LOOK.page },
  bar: { height: 56, justifyContent: 'center', paddingHorizontal: 20 },
  barWide: { paddingHorizontal: 32 },
  barTitle: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barCancel: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  formPhone: { gap: 16, paddingTop: 8, paddingHorizontal: 20, paddingBottom: 140 },
  formWide: { paddingTop: WIDE_TOP - 4, paddingHorizontal: 32, paddingBottom: 32 },
  foot: {
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: LOOK.page,
  },
  footWide: { alignItems: 'flex-end', paddingHorizontal: 32 },
  create: { minWidth: 220 },
  field: { gap: 6, paddingTop: 8, paddingBottom: 10 },
  underField: { paddingBottom: 10 },
  underHeading: { paddingBottom: 6 },
  label: {
    minHeight: 22,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
  },
  required: {
    minHeight: 20,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: LOOK.hair,
  },
  box: {
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 8,
    backgroundColor: tokens.colorCard,
    fontSize: 17,
  },
  picked: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  counter: { textAlign: 'right' },
  moment: { flexDirection: 'row', gap: 8 },
  momentStacked: { flexDirection: 'column' },
  host: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 8, paddingBottom: 10 },
  hostGrip: { height: 48, justifyContent: 'center' },
  hostRemove: { width: 32, height: 48, alignItems: 'center', justifyContent: 'center' },
  hair: { height: 1, backgroundColor: LOOK.hair },
  addHost: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
