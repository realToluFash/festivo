import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SearchField } from '../../components/EventsSearch.tsx';
import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { ReadOut, readOut } from '../../components/ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { Text } from '../../components/Text.tsx';
import { MessageSheetHead } from '../../components/messages/MessageSheetHead.tsx';
import { ChangeMessagePanel, ChangeSheetItem } from '../../components/messages/ChangeSheetItem.tsx';
import { Toast } from '../../components/Toast.tsx';
import { tokens } from '../../theme/tokens.ts';
import { MomentBox, type Picking, PickerLayer, pick } from '../datePicker/MomentPick.tsx';
import { AlertLine, EventField } from '../events/EventEdits.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import {
  type Anchor,
  AnchoredMenu,
  FocusedScreen,
  Row,
  TextAction,
} from '../../components/Summary.tsx';
import { ChannelPill } from './CheckCard.tsx';
import { HeldMoment } from './HeldMoment.tsx';
import { NoGuestsMatch } from './ToPanels.tsx';
import { EscapeAsBackView } from '../../../modules/escape-as-back/index.ts';
import { backDropsKeys } from './keysFirstBack.ts';
import {
  type Moment,
  type ReachFilter,
  type TellChange,
  dayWords,
  laterRefused,
} from './MessagesModel.ts';
import {
  STANDARD,
  type TellRun,
  UNREACHABLE,
  figuresArrive,
  heldWords,
  askedHint,
  longerWords,
  messageLines,
  waitLinesOf,
  tellTitle,
} from './TellKinds.ts';
import type { FilterOption } from './Reach.ts';
import { formatCount, EVENT_ENDS } from './MessagesSample.ts';
import { W, say } from './MessagesWords.ts';
import { type MatchFeed, latestSenderOf, matchWords, openingSearch } from './NoticeStates.ts';
import { sayNotice } from './NoticeWords.ts';
import { type SoirelyStop, refusalOf } from './SoirelyStop.ts';
import { StopNotice, StopRefusalLine } from './SoirelyStopParts.tsx';

type Opener = RefObject<ScreenReaderTarget | null>;

/** Filter on Who it reached, as a radio group with each count: a sheet on the phone, a 360 popover under Filter on the iPad. */
export function FilterPicker({
  open,
  options,
  on,
  phone,
  at,
  opener,
  onChoose,
  onClose,
}: {
  open: boolean;
  options: readonly FilterOption[];
  on: ReachFilter;
  phone: boolean;
  at: Anchor | null;
  opener: Opener;
  onChoose: (filter: ReachFilter) => void;
  onClose: () => void;
}) {
  const picked = useRef<ViewInstance>(null);

  useEffect(() => {
    if (!open) return;
    const later = setTimeout(() => moveScreenReaderFocus(picked.current), 600);

    return () => clearTimeout(later);
  }, [open]);

  const body = (
    <View style={phone ? styles.sheetBody : styles.menuBody}>
      <MessageSheetHead title={W.filter} close={W.closeFilter} onClose={onClose} />
      <View accessibilityRole="radiogroup">
        {options.map((option) => (
          <Row
            key={option.key}
            ref={option.key === on ? picked : undefined}
            title={option.word}
            lead={<RadioMark on={option.key === on} />}
            value={String(option.count)}
            accent={option.key === on}
            pad={tokens.spaceSm}
            onPress={() => onChoose(option.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: option.key === on }}
            accessibilityLabel={`${option.word}, ${option.count}`}
            testID={`messages.filter.${option.key}`}
          />
        ))}
      </View>
    </View>
  );

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={onClose}
        scrimLabel={W.closeFilter}
        opener={opener}
        testID="messages.filterSheet"
      >
        {body}
      </Sheet>
    );

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={onClose}
      opener={opener}
      width={360}
      align="end"
      testID="messages.filterPopover"
    >
      {body}
    </AnchoredMenu>
  );
}

/** Tell guests (sc-4330): Soirely's prepared message goes by every channel, a note goes on their page only, and Send never sends before the figures show. */
export function TellGuests({
  open,
  change,
  run,
  phone,
  opener,
  onSend,
  onNotNow,
  onRun,
  before = null,
  stop,
}: {
  open: boolean;
  change: TellChange;
  run: TellRun;
  /** sc-156159: Soirely's stop, and whether it refused this sheet's Send; required so no opener forgets it. */
  stop: { stop: SoirelyStop | undefined; refused: boolean };
  /** A change the save made beside the guests' message (sc-3780: Reply by moved with the start). */
  before?: string | null;
  phone: boolean;
  opener: Opener;
  onSend: () => void;
  onNotNow: () => void;
  onRun: (run: TellRun) => void;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState(run.note);
  const scroll = useRef<ScrollViewInstance>(null);
  const refusedPress = stop.refused ? (stop.stop?.refused ?? 0) : 0;
  // Not now clears the refusal; the press it answered stays, so closing the sheet scrolls nothing.
  const [lastPress, setLastPress] = useState(refusedPress);
  if (refusedPress > 0 && refusedPress !== lastPress) setLastPress(refusedPress);
  useEffect(() => {
    if (refusedPress > 0) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [refusedPress]);
  const figures = change.figures ?? STANDARD;
  const shown = run.figures === 'shown';
  const loadingFigures = run.figures === 'loading';
  const held = heldWords(change, t);
  const asked = askedHint(change);
  const longer = longerWords(change);
  const title = tellTitle(change, run);
  const who = change.parts != null ? null : change.who === undefined ? W.tellWho : change.who;
  useEffect(() => {
    if (!run.arriving) return undefined;
    const later = setTimeout(() => onRun(figuresArrive(run)), ARRIVE_MS);

    return () => clearTimeout(later);
  }, [run, onRun]);
  useEffect(() => {
    if (open && run.line?.alert === true) return readOut(run.line.words, { interrupts: true });

    return undefined;
  }, [open, run.line, run.tries]);
  const chips = (['email', 'sms', 'wa'] as const).filter((key) => figures[key] > 0);
  const quiet = (text: string) => (
    <Text size={13.5} weight="medium" style={[styles.secondary, styles.line135]}>
      {text}
    </Text>
  );
  const parts = (
    <>
      <StopNotice stop={stop.stop} testID="messages.tell.stopNotice" />
      {stop.refused && (
        <StopRefusalLine
          refusal={refusalOf('composer')}
          press={stop.stop?.refused ?? 0}
          testID="messages.tell.stopRefused"
        />
      )}
      {who != null && (
        <Text size={15} weight="medium" style={[styles.secondary, styles.line15]}>
          {who}
        </Text>
      )}
      <View
        key={loadingFigures ? 'loading' : 'settled'}
        style={styles.block}
        accessibilityState={loadingFigures ? { busy: true } : undefined}
        testID="messages.tell.figures"
      >
        <Text size={14} weight="semibold">
          {W.sentBy}
        </Text>
        {shown ? (
          <View style={styles.pills}>
            {chips.map((key) => (
              <ChannelPill key={key} channel={key} count={figures[key]} />
            ))}
          </View>
        ) : (
          <View style={styles.pills} accessible={false}>
            <View style={styles.shapeChip} />
            <View style={styles.shapeChip} />
            <View style={styles.shapeChip} />
          </View>
        )}
      </View>
      {shown && figures.cannot > 0 && (
        <View>
          <View style={styles.info}>
            <View style={styles.markTop}>
              <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
            </View>
            <Text size={14} weight="medium" style={[styles.grow, styles.secondary, styles.line14]}>
              {say.cannotBeReached(figures.cannot)}
            </Text>
          </View>
          <Pressable
            onPress={() => onRun({ ...run, seeWho: !run.seeWho })}
            style={({ pressed }) => [styles.seeWho, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ expanded: run.seeWho }}
            testID="messages.tell.seeWho"
          >
            <Text size={15} weight="semibold" style={styles.accent}>
              {W.seeWho}
            </Text>
            <Glyph
              name={run.seeWho ? 'up' : 'down'}
              size={14}
              ink={tokens.colorAccentText}
              weight={2.4}
            />
          </Pressable>
          {run.seeWho && (
            <View style={styles.seeList} testID="messages.tell.seeWhoList">
              {UNREACHABLE.map((one) => (
                <View key={one.name} style={styles.seeRow} accessible>
                  <Text size={15} weight="semibold">
                    {one.name}
                  </Text>
                  <Text size={13.5} weight="medium" style={[styles.secondary, styles.line135]}>
                    {one.why}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
      {!shown && <View style={styles.shapeLine} accessible={false} />}
      {before != null && (
        <Text size={15} weight="medium" style={[styles.secondary, styles.line15]}>
          {before}
        </Text>
      )}
      <View style={styles.block}>
        <Text size={14} weight="semibold">
          {W.message}
        </Text>
        {change.parts == null ? (
          <ChangeMessagePanel lines={messageLines(change)} />
        ) : (
          change.parts.map((part) => (
            <ChangeSheetItem key={part.item} heading={part.item} audience={part.who}>
              <ChangeMessagePanel lines={messageLines(part)} />
            </ChangeSheetItem>
          ))
        )}
        {asked != null && quiet(asked)}
        {quiet(W.ownLanguage)}
        {change.address === true && quiet(W.addressAdded)}
        {change.tables === true && quiet(W.ownTable)}
      </View>
      <EventField label={W.noteForGuests} optional help={W.noteOnPage}>
        <TextField
          value={note}
          onChangeText={setNote}
          multiline
          autoCorrect
          spellCheck
          autoCapitalize="sentences"
          style={styles.note}
          accessibilityLabel={W.noteForGuests}
          testID="messages.tell.note"
        />
      </EventField>
      {shown ? (
        figures.credits != null && (
          <View>
            <Text size={14} weight="medium" style={[styles.line14, styles.figures]}>
              {say.tellCredits(figures.credits, figures.sms > 0, figures.wa > 0)}
            </Text>
            {held == null && (
              <Text size={14} weight="medium" style={[styles.line14, styles.figures]}>
                {say.balanceAfter(formatCount(figures.balance - figures.credits))}
              </Text>
            )}
            {longer != null && quiet(longer)}
          </View>
        )
      ) : (
        <View style={styles.shapeLines} accessible={false}>
          <View style={styles.shapeLine} />
          <View style={[styles.shapeLine, styles.shapeShort]} />
        </View>
      )}
      {shown &&
        waitLinesOf(change, t).map((line) => (
          <WaitLine key={line.ink} words={line.words} ink={WAIT_INK[line.ink]} />
        ))}
      {run.line != null &&
        (run.line.alert ? (
          <AlertLine key={run.tries} text={run.line.words} />
        ) : (
          <ReadOut
            words={run.line.words}
            answer={run.tries}
            style={[styles.info, styles.status]}
            accessible
            testID="messages.tell.status"
          >
            <View style={styles.markTop}>
              <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
            </View>
            <Text size={14} weight="medium" style={[styles.grow, styles.line14]}>
              {run.line.words}
            </Text>
          </ReadOut>
        ))}
    </>
  );

  if (!phone)
    return (
      <FocusedScreen
        open={open}
        title={title}
        cancelLabel={W.notNow}
        verb={{ label: W.send, on: true, onPress: onSend, testID: 'messages.tell.send' }}
        onCancel={onNotNow}
        cancelTestID="messages.tell.notNow"
        opener={opener}
        gap={14}
        toTop={lastPress}
        testID="messages.tell"
      >
        {parts}
      </FocusedScreen>
    );

  return (
    <Sheet open={open} onClose={onNotNow} opener={opener} headingTakesFocus testID="messages.tell">
      <ScrollView
        ref={scroll}
        style={styles.tellScroll}
        contentContainerStyle={styles.sheetBody}
        keyboardShouldPersistTaps="handled"
      >
        <MessageSheetHead title={title} close={W.notNow} onClose={onNotNow} />
        {parts}
        <Pill label={W.send} onPress={onSend} testID="messages.tell.send" />
        <TextAction label={W.notNow} onPress={onNotNow} testID="messages.tell.notNow" />
      </ScrollView>
    </Sheet>
  );
}

const ARRIVE_MS = 1000;

const WAIT_INK = { attention: tokens.colorAttentionText, secondary: tokens.colorInkSecondary };

function WaitLine({ words, ink }: { words: string; ink: string }) {
  return (
    <View style={styles.info}>
      <View style={styles.markTop}>
        <Glyph name="clock" size={15} ink={ink} weight={2.2} />
      </View>
      <Text size={14} weight="medium" style={[styles.grow, styles.line14, { color: ink }]}>
        {words}
      </Text>
    </View>
  );
}

/** A toast at the top of the phone; over a pushed screen it sits under the nav bar, so Back stays a 44 pt target (sc-186625). */
export function TopToast({
  words,
  under = null,
  onClose,
}: {
  words: string;
  /** Where the pushed screen's nav bar ends, from the top of the phone. */
  under?: number | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.topToast, { top: (under ?? insets.top) + tokens.spaceXxs }]}
      pointerEvents="box-none"
      testID="messages.topToast"
    >
      <Toast key={words} words={words} onClose={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  markTop: { paddingTop: tokens.spaceHair },
  sheetBody: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceXl,
  },
  menuBody: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceSm,
  },
  bellItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  bellTile: {
    width: 40,
    height: 40,
    borderRadius: tokens.spaceLg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  bellTitle: { lineHeight: 16 * 1.35 },
  bellLine: { marginTop: 3, lineHeight: 13.5 * 1.4 },
  unread: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    marginTop: tokens.spaceXs,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  popover: {
    paddingTop: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceXs,
  },
  bellHead: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: tokens.colorCard,
  },
  bellTop: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceXxl,
  },
  bellPage: { paddingHorizontal: tokens.spaceXxl, gap: tokens.spaceSm },
  pageTitle: {
    paddingTop: 14,
    paddingBottom: tokens.spaceXs,
    letterSpacing: -0.6,
    lineHeight: 30 * 1.12,
  },
  pushAt: { position: 'absolute', left: tokens.spaceMd, right: tokens.spaceMd },
  push: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorInset,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  pushTile: {
    width: 38,
    height: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccent,
  },
  pushHead: { flexDirection: 'row', gap: tokens.spaceXs },
  block: { gap: 7 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  note: { minHeight: 52, maxHeight: 120 },
  status: {
    paddingVertical: 10,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  seeWho: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spaceXs,
  },
  seeList: { gap: tokens.spaceMd, paddingLeft: 23, paddingBottom: tokens.spaceXs },
  seeRow: { gap: 2 },
  shapeChip: {
    width: 84,
    height: 30,
    borderRadius: 15,
    backgroundColor: tokens.colorNeutralFill,
  },
  shapeLines: { gap: tokens.spaceSm },
  shapeLine: {
    height: 12,
    borderRadius: 6,
    width: '70%',
    backgroundColor: tokens.colorNeutralFill,
  },
  shapeShort: { width: '45%' },
  tellScroll: { maxHeight: 700 },
  line14: { lineHeight: 14 * 1.45 },
  line135: { lineHeight: 13.5 * 1.45 },
  line15: { lineHeight: 15 * 1.45 },
  segments: {
    flexDirection: 'row',
    padding: tokens.spaceXxs,
    gap: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    flex: 1,
    minHeight: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  segmentOn: { backgroundColor: tokens.colorCard, ...tokens.elevationNative.raised.ios },
  pair: { flexDirection: 'row', gap: tokens.spaceSm },
  topToast: {
    position: 'absolute',
    left: tokens.spaceXl,
    right: tokens.spaceXl,
    alignItems: 'center',
  },
});

/** Who is this? (sc-3976's match): Search guests, the guests as radios, and This is {guest}; a sheet on the phone, a 540 dialog on the iPad. */
export function MatchPicker({
  open,
  phone,
  feed,
  seeded,
  opener,
  onMatch,
  onClose,
}: {
  open: boolean;
  phone: boolean;
  feed: MatchFeed;
  seeded: boolean;
  opener: Opener;
  onMatch: (name: string) => void;
  onClose: () => void;
}) {
  const { picks, first } = feed;
  const [sender, setSender] = useState(() => latestSenderOf(feed.senders));
  const [search, setSearch] = useState(() => openingSearch(feed, seeded));
  const [picked, setPicked] = useState(first.picked);
  const searchRef = useRef<TextInputInstance>(null);
  const shown = picks.filter((one) => one.name.toLowerCase().includes(search.trim().toLowerCase()));
  const words = matchWords(feed, sender, picked);
  const back = () => {
    const keysOnly = backDropsKeys({
      android: Platform.OS === 'android',
      nativeBack: EscapeAsBackView != null,
      keysUp: Keyboard.isVisible(),
    });
    if (keysOnly) {
      searchRef.current?.blur();
      Keyboard.dismiss();
      return;
    }
    onClose();
  };
  const body = (
    <>
      {words.senders.length > 0 && (
        <View accessibilityRole="radiogroup">
          <Text size={13.5} weight="semibold" style={[styles.secondary, styles.line135]}>
            {sayNotice.whichSender}
          </Text>
          {words.senders.map((one, index) => (
            <Row
              key={one.id}
              title={one.title}
              line={one.line}
              lead={<RadioMark on={index === sender} />}
              accent={index === sender}
              pad={tokens.spaceSm}
              onPress={() => setSender(index)}
              accessibilityRole="radio"
              accessibilityState={{ checked: index === sender }}
              accessibilityLabel={`${one.title}, ${one.line}`}
              testID={`messages.match.sender.${one.id}`}
            />
          ))}
        </View>
      )}
      {words.number != null && (
        <Text size={14} weight="medium" style={[styles.secondary, styles.line14]}>
          {words.number}
        </Text>
      )}
      <SearchField
        ref={searchRef}
        typed={search}
        off={false}
        width={null}
        onTyped={setSearch}
        onSearch={() => undefined}
        onClear={() => setSearch('')}
        label={W.searchGuests}
        testID="messages.match.search"
      />
      <View accessibilityRole="radiogroup">
        {shown.map((one) => (
          <Row
            key={one.name}
            title={one.name}
            {...(one.line === '' ? {} : { line: one.line })}
            lead={<RadioMark on={one.name === picked} />}
            accent={one.name === picked}
            pad={tokens.spaceSm}
            onPress={() => setPicked(one.name)}
            accessibilityRole="radio"
            accessibilityState={{ checked: one.name === picked }}
            accessibilityLabel={one.line === '' ? one.name : `${one.name}, ${one.line}`}
            testID={`messages.match.${one.name}`}
          />
        ))}
      </View>
      {shown.length === 0 && (
        <NoGuestsMatch onClear={() => setSearch('')} testID="messages.match.clear" />
      )}
      {words.hint != null && (
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.line135]}>
          {words.hint}
        </Text>
      )}
    </>
  );

  if (!phone)
    return (
      <FocusedScreen
        open={open}
        title={W.whoIsThis}
        verb={{
          label: say.thisIs(picked),
          on: picked !== '',
          onPress: () => onMatch(picked),
          testID: 'messages.match.go',
        }}
        onCancel={onClose}
        opener={opener}
        gap={14}
        testID="messages.match"
      >
        {body}
      </FocusedScreen>
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      onBack={back}
      scrimLabel="Close"
      scrimKeysFirst
      opener={opener}
      testID="messages.match"
    >
      <SheetScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
        <MessageSheetHead title={W.whoIsThis} close="Close" onClose={onClose} />
        {body}
        <Pill
          label={say.thisIs(picked)}
          onPress={() => onMatch(picked)}
          testID="messages.match.go"
        />
      </SheetScrollView>
    </Sheet>
  );
}

/** When it goes (sc-3963's Later): Now or Later, the date and time in the event's zone, and Schedule; a refused time says the rule in red. */
export function WhenItGoes({
  open,
  phone,
  start,
  kept = false,
  waiting = false,
  locale,
  opener,
  onSchedule,
  onNow,
  onClose,
}: {
  open: boolean;
  phone: boolean;
  start: Moment;
  /** `start` is the time of a Schedule that did not go: past or too soon by now, it opens refused (sc-219202). */
  kept?: boolean;
  /** Schedule pressed and not answered; closing the sheet does not stop it. */
  waiting?: boolean;
  locale: string;
  opener: Opener;
  onSchedule: (at: Moment) => void;
  onNow: () => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState(start);
  const [wrong, setWrong] = useState(() => kept && laterRefused(start));
  const [picking, setPicking] = useState<Picking | null>(null);
  const later = useRef<ViewInstance>(null);
  const schedule = () => {
    if (waiting) return;
    if (laterRefused(at)) {
      setWrong(true);
      return;
    }
    onSchedule(at);
  };
  const choose = (mode: 'date' | 'time') => {
    pick(
      {
        title: W.zone,
        mode,
        field: at,
        take: (next) => {
          setAt(next);
          setWrong(laterRefused(next) && wrong);
        },
      },
      setPicking,
    );
  };

  useEffect(() => {
    if (!open) return undefined;
    const soon = setTimeout(() => moveScreenReaderFocus(later.current), 600);

    return () => clearTimeout(soon);
  }, [open]);

  return (
    <FocusedScreen
      open={open}
      title={W.whenItGoes}
      verb={
        phone
          ? null
          : { label: W.schedule, on: !waiting, onPress: schedule, testID: 'messages.when.go' }
      }
      onCancel={onClose}
      opener={opener}
      gap={14}
      over={
        picking == null
          ? null
          : {
              layer: (
                <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
              ),
              onClose: () => setPicking(null),
            }
      }
      testID="messages.when"
    >
      <View style={styles.segments} accessibilityRole="radiogroup">
        {[W.now, W.laterChoice].map((word) => {
          const on = word === W.laterChoice;
          return (
            <Pressable
              key={word}
              ref={on ? later : undefined}
              onPress={on ? undefined : onNow}
              style={[styles.segment, on && styles.segmentOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={word}
              testID={`messages.when.${word}`}
            >
              <Text
                size={15}
                weight="semibold"
                accessible={false}
                style={on ? undefined : styles.secondary}
              >
                {word}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.block}>
        <Text size={14} weight="semibold">
          {`${W.dateAndTime} · ${W.zone}`}
        </Text>
        <View style={styles.pair}>
          {waiting ? (
            <>
              <HeldMoment
                label={W.date}
                mode="date"
                value={at.date}
                locale={locale}
                testID="messages.when.date"
              />
              <HeldMoment
                label={W.time}
                mode="time"
                value={at.time}
                locale={locale}
                width={104}
                testID="messages.when.time"
              />
            </>
          ) : (
            <>
              <MomentBox
                label={W.date}
                mode="date"
                value={at.date}
                locale={locale}
                wrong={wrong}
                onPress={() => choose('date')}
                testID="messages.when.date"
              />
              <MomentBox
                label={W.time}
                mode="time"
                value={at.time}
                locale={locale}
                width={104}
                wrong={wrong}
                onPress={() => choose('time')}
                testID="messages.when.time"
              />
            </>
          )}
        </View>
      </View>
      {wrong ? (
        <AlertLine text={say.laterRule(dayWords(EVENT_ENDS.date, locale), EVENT_ENDS.time)} small />
      ) : (
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.line135]}>
          {say.laterRule(dayWords(EVENT_ENDS.date, locale), EVENT_ENDS.time)}
        </Text>
      )}
      <Text size={13.5} weight="medium" style={[styles.secondary, styles.line135]}>
        {W.laterEstimate}
      </Text>
      {phone && (
        <Pill
          label={say.scheduleFor(dayWords(at.date, locale), at.time)}
          kind={waiting ? 'off' : 'primary'}
          onPress={schedule}
          testID="messages.when.go"
        />
      )}
    </FocusedScreen>
  );
}
