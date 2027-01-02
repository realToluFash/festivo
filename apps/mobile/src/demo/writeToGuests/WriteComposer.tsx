import { MESSAGE_MAXIMUM, SUBJECT_MAXIMUM } from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  type StyleProp,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { MessageGlyph } from '../../components/MessageMarks.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { putKeysAway, useKeysUp } from '../../components/keyboardWatch.ts';
import { readOut } from '../../components/ReadOut.tsx';
import {
  moveScreenReaderFocus,
  moveTabletKeys,
  useScreenReaderOn,
} from '../../components/screenReaderFocus.ts';
import { SETTLED_MS, useWindowOrigin } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { bandHeights } from '../bandFit.ts';
import { keysMayShorten, useBandPlace } from '../BandPlace.tsx';
import { FieldBox, KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { FieldHint } from '../FieldHint.tsx';
import { onEarlierDay } from '../guestList/guestListRules.ts';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { Measured } from '../../components/Measured.tsx';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { EventLine } from './WriteEvent.tsx';
import { Facts } from './WriteFacts.tsx';
import { CaretBox } from './CaretBox.tsx';
import { ChannelChip } from './ChannelChip.tsx';
import { MessageField, lineOf } from './WriteField.tsx';
import { type BodyHandle, LayerBody, useKeysAtFoot, useWholeWindow } from './WriteLayer.tsx';
import {
  BarPill,
  BarTitle,
  ErrorLine,
  HelpLine,
  LinkButton,
  PRESS_ROUND,
  RULE,
  SheetBar,
} from './WriteParts.tsx';
import { MessagePreview } from './WritePreview.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { BandRow, ToBand } from './WriteToBand.tsx';
import { FIELD_MOST, LINES_IN_SIGHT, keptOverKeys } from './composerFit.ts';
import type { Retry } from './useTriesAgain.ts';
import { Rows, useBring, useParts, useWhole, useWholeRows } from './useWholeRows.ts';
import { MESSAGE, MESSAGE_CARET, RECOUNTS } from './wholeRows.ts';
import { type Act, type Flow, maySend, mealsLost, nameAlone, writtenTo } from './writeFlow.ts';
import {
  barLine,
  channelNames,
  channelWord,
  chipWord,
  countLine,
  runOn,
  deliveryLine,
  laterDate,
  laterTime,
  plannedLines,
  toLine,
  unbroken,
} from './writeLines.ts';
import {
  type Channel,
  CHANNELS,
  excludedFrom,
  isBlank,
  hasNoConditionYet,
  planOf,
} from './writeRules.ts';
import { story } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;
const SIDE = 20;

interface Tall {
  bar: number | null;
  /** To the end of the last. */
  tools: number | null;
  title: number;
}

export type Openers = Readonly<
  Record<'chipRef' | 'insertRef' | 'whenRef' | 'sendRef' | 'asRef', RefObject<ViewInstance | null>>
>;

/** The box a message is written in: a sheet's inside on a phone, the pane beside the list on an iPad. */
export function Composer({
  flow,
  act,
  asOf,
  retry,
  typing,
  most,
  chipRef,
  toRef,
  insertRef,
  whenRef,
  sendRef,
  asRef,
  bodyRef,
  caretRef,
  titleRef,
  onClose,
}: {
  flow: Flow;
  act: (one: Act) => void;
  /** When its guests were last counted, while there is no connection to count them again. */
  asOf: string | null;
  retry: Omit<Retry, 'watched'>;
  typing: boolean;
  /** How tall the pane is where the box does not follow it down by itself: on Android, as a failed try makes the band taller over the keyboard. */
  most: number | null;
  toRef: RefObject<ViewInstance | null>;
  bodyRef: RefObject<TextInputInstance | null>;
  caretRef: RefObject<{ at: number; next: number | null }>;
  titleRef: RefObject<TextHandle | null>;
  onClose: () => void;
} & Openers) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  const size = useFieldSize();
  const { bottom } = useSafeAreaInsets();
  const { height } = useWholeWindow();
  const origin = useWindowOrigin();
  const [short, setShort] = useState({ now: 0, still: 0, of: 0, width: 0 });
  const box = useRef<ViewInstance>(null);
  const content = useRef<BodyHandle>(null);
  const notice = useRef<ViewInstance>(null);
  const keysUp = useKeysUp();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const cover = useKeysAtFoot();
  const keys = Math.max(0, cover - (phone ? 0 : short.now));
  const { written, previewing, scheduled, problem, sheet } = flow;
  const mark = useMarkSize(18);
  const ready = maySend(written);
  const send = scheduled == null ? t('eventMessages.send') : t('eventMessages.save');
  const refused = flow.refused && sheet == null && scheduled != null;
  const open = (which: 'to' | 'insert' | 'when') => {
    putKeysAway();
    act({ do: 'sheet', sheet: which });
  };
  const one = nameAlone(flow);
  const lost = mealsLost(flow);
  const previews = ready && !lost;
  const who = barLine(
    speech,
    written.to,
    flow.saved,
    lost ? null : writtenTo(flow).length,
    one,
    asOf,
  );
  const wideWho = !phone || one != null || (asOf != null && who.length > 1);
  const named = layout !== 'landscape';
  const typedIn = useCallback(
    () => (bodyRef.current?.isFocused() ? MESSAGE_CARET : 'title'),
    [bodyRef],
  );
  const reader = useScreenReaderOn();
  const [begunOffline, setBegunOffline] = useState(asOf != null);
  if (asOf != null && !begunOffline) setBegunOffline(true);
  // Kept once it is online again, or Send would move as Try again works.
  const apart = !phone && stacked && begunOffline;
  const [tall, setTall] = useState<Tall>({ bar: null, tools: null, title: 0 });
  const tallIs = (which: keyof Tall, high: number) =>
    setTall((was) => (was[which] === high ? was : { ...was, [which]: high }));
  const tallOf = (which: keyof Tall) => (event: LayoutChangeEvent) =>
    tallIs(which, event.nativeEvent.layout.height);
  // Their row is squeezed to nothing where the keyboard leaves it no room.
  const onLastTool = (event: LayoutChangeEvent) => {
    const { y, height: high } = event.nativeEvent.layout;
    tallIs('tools', y + high);
  };
  const line = lineOf(size);
  const clear = phone ? bottom - 14 : bottom;
  const footUnder = cover > 0 ? Math.max(0, clear - cover) : Math.max(clear, 4);
  // Android's window has given the keys their room by now, and the page is measured as it was before.
  const overStill = Math.max(0, cover - short.still);
  const band = useBandPlace(
    !phone && begunOffline ? keptOverKeys({ ...tall, line, keys: overStill + footUnder }) : null,
    'under',
    apart ? tall.title : 0,
  );
  const inPage = asOf != null && band.moving != null;
  const status = useRef<ViewInstance>(null);
  const again = useRef<ViewInstance>(null);
  const bandHigh = useRef(0);
  const onBandHigh = useCallback((high: number) => {
    const was = bandHigh.current;
    // One that grows in sight, as a failed try makes it, stays there.
    content.current?.shift(high - was, high > was ? was : 0);
    bandHigh.current = high;
  }, []);
  const fit = `${who.join()} ${size} ${layout} ${keys} ${band.spared} ${inPage}`;
  const rows = useWholeRows({
    on: !phone,
    footCuts: apart && asOf != null,
    foot: 12,
    page: content,
    typedIn,
    reader,
    fit,
  });
  const [caretAt, setCaretAt] = useState<number | null>(null);
  const [unfit, setUnfit] = useState<string | null>(null);
  // One that came and went would move the page, and Android would then bring the message back into sight and a screen reader with it.
  const naming = keysUp && band.spared && (rows.clipped || reader) && !previewing && unfit !== fit;
  const go = () => {
    putKeysAway();
    act({ do: scheduled == null ? 'send' : 'keep' });
  };

  useEffect(() => {
    if (!typing) return undefined;
    const wait = setTimeout(() => bodyRef.current?.focus(), 700);

    return () => clearTimeout(wait);
  }, [typing, bodyRef]);
  useEffect(() => {
    if (refused) content.current?.show(notice.current);
  }, [refused, flow.refusals]);
  const toBand = (byKeys: boolean) => {
    content.current?.toTop();
    setTimeout(() => {
      // A touch leaves the keys in the message. iPadOS gives them to a control only, so there they go to Try again.
      if (byKeys) moveTabletKeys(Platform.OS === 'ios' ? again.current : status.current);
      moveScreenReaderFocus(status.current);
    }, SETTLED_MS);
  };
  const { busy, still, held } = retry;
  const draft = `${written.title}\n${written.wire}`;
  const last = useRef({ inPage, busy, still, draft, pressedAt: null as string | null });
  useEffect(() => {
    const was = last.current;
    const pressedAt = busy ? (was.busy ? was.pressedAt : draft) : still ? was.pressedAt : null;
    last.current = { inPage, busy, still, draft, pressedAt };
    if (!still || was.still || !inPage || was.inPage) return;
    // The band is laid first, and the page moved under it, which would stop a scroll begun now.
    setTimeout(() => {
      const { draft: now, pressedAt: then } = last.current;
      if (then === now) content.current?.toTop();
      setTimeout(() => {
        if (held.keys) moveTabletKeys(again.current);
        if (held.reader) moveScreenReaderFocus(again.current);
      }, SETTLED_MS);
    }, SETTLED_MS);
  }, [inPage, busy, still, draft, held]);
  const title = previewing
    ? t('eventMessages.preview')
    : isBlank(written.title) || scheduled == null
      ? t('eventMessages.newMessage')
      : written.title;

  return (
    <View
      ref={box}
      onLayout={() =>
        box.current?.measureInWindow((_x, y, wide, high) => {
          const now = height - (y - origin) - high;
          setShort((was) => {
            // By its foot and not its height: the band may leave for the page, and the box grow, before the keys are said to be up.
            const raised = was.width === wide && now > was.still && keysMayShorten();

            return {
              now,
              still: was.of === height && (keysUp || raised) ? was.still : now,
              of: height,
              width: wide,
            };
          });
        })
      }
      style={[styles.box, { paddingBottom: keys }, most != null && { maxHeight: most }]}
      testID="demo.write.composer"
    >
      {apart && (
        <TitleRow title={title} titleRef={titleRef} shown={band.spared} onLaid={tallOf('title')} />
      )}
      <View onLayout={tallOf('bar')} testID="demo.write.bar">
        <SheetBar
          title={title}
          titleRef={titleRef}
          titled={!apart}
          middle={
            apart && inPage && rows.bandPast && !previewing ? (
              <ToBand asOf={asOf} onPress={toBand} />
            ) : undefined
          }
          titleLines={2}
          event={
            named &&
            !stacked && <EventLine style={[styles.event, { paddingTop: phone ? 2 : 10 }]} />
          }
          under={
            naming && !wideWho ? (
              <Facts
                facts={who}
                size={13}
                line={1.3}
                ink={INK2}
                figures
                centred
                testID="demo.write.bar.who"
              />
            ) : null
          }
          back={previewing ? t('eventMessages.edit') : t('eventBudget.mark.close')}
          onBack={() => {
            if (previewing) {
              act({ do: 'preview', on: false });
              return;
            }
            putKeysAway();
            onClose();
          }}
          end={
            <View ref={sendRef} collapsable={false}>
              <BarPill label={send} off={!ready} onPress={go} testID="demo.write.send" />
            </View>
          }
          stacked={stacked}
          gutter={SIDE}
          testID="demo.write.composer"
        />
      </View>
      {naming && wideWho && (
        <View
          style={styles.barOne}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {one != null ? (
            <Words
              size={15}
              line={1.3}
              weight="semibold"
              style={styles.event}
              testID="demo.write.bar.who"
            >
              {who.join()}
            </Words>
          ) : (
            <Facts
              facts={runOn(who, asOf)}
              size={15}
              line={1.3}
              weight="semibold"
              figures
              centred
              testID="demo.write.bar.who"
            />
          )}
        </View>
      )}
      <View style={styles.rule} />
      <View style={[styles.grow, !previewing && styles.gone]}>
        {previewing && <MessagePreview flow={flow} act={act} asRef={asRef} />}
      </View>
      <View style={[styles.grow, previewing && styles.gone]}>
        <View style={styles.grow}>
          <LayerBody
            handle={content}
            foot={rows.foot}
            rests={rows.rests}
            onScrolled={(y) => rows.saw({ y })}
            onSized={(room) => {
              rows.sized(room, naming);
              if (naming && room < LINES_IN_SIGHT * line) setUnfit(fit);
            }}
            testID="demo.write.composer.body"
          >
            <Rows.Provider value={rows.standing}>
              {inPage && (
                <BandRow
                  asOf={asOf}
                  side={SIDE}
                  retry={retry}
                  statusRef={status}
                  retryRef={again}
                  onHigh={onBandHigh}
                />
              )}
              {named && stacked && (
                <Row at="event" style={styles.eventInside}>
                  <EventLine />
                </Row>
              )}
              {scheduled?.goesAt != null && (
                <Row at="editing">
                  <HelpLine
                    glyph="clock"
                    glyphSize={16}
                    size={14}
                    words={t('eventMessages.editing', {
                      date: laterDate(speech, scheduled.goesAt),
                      time: laterTime(speech, scheduled.goesAt),
                    })}
                  />
                </Row>
              )}
              {refused && (
                <Row key={flow.refusals} at="refused" ref={notice} style={styles.refused}>
                  <Notice
                    kind="fail"
                    words={t('eventMessages.notSavedOffline')}
                    testID="demo.write.edit.refused"
                  />
                </Row>
              )}
              <Row at="to" ref={toRef}>
                {scheduled == null && one != null ? (
                  <ToOne name={one} changeRef={chipRef} onChange={() => open('to')} />
                ) : scheduled == null ? (
                  <ToRow flow={flow} asOf={asOf} chipRef={chipRef} onPress={() => open('to')} />
                ) : (
                  <SavedTo flow={flow} asOf={asOf} />
                )}
                {lost && <MealsRefused pressed={problem === 'meals'} />}
              </Row>
              <Row at="by">
                <By flow={flow} act={act} />
              </Row>
              <Row at="title">
                <FieldBox>
                  <TitleField flow={flow} act={act} stacked={stacked} bodyRef={bodyRef} />
                  {problem === 'title' && (
                    <ErrorLine
                      words={story(t, 'titleTooLong', { count: SUBJECT_MAXIMUM })}
                      testID="demo.write.title.error"
                    />
                  )}
                </FieldBox>
              </Row>
              <Body onPress={() => bodyRef.current?.focus()}>
                <CaretBox
                  t={t}
                  wire={written.wire}
                  at={caretAt}
                  size={size}
                  wrong={problem === 'message'}
                >
                  <MessageField
                    t={t}
                    wire={written.wire}
                    wrong={problem === 'message'}
                    size={size}
                    fieldRef={bodyRef}
                    caretRef={caretRef}
                    onCaret={setCaretAt}
                    onWire={(wire) => act({ do: 'write', part: { wire } })}
                  />
                  {problem === 'message' && (
                    <ErrorLine
                      words={t('eventMessages.messageTooLong', { count: MESSAGE_MAXIMUM })}
                      testID="demo.write.body.error"
                    />
                  )}
                </CaretBox>
              </Body>
            </Rows.Provider>
          </LayerBody>
          {rows.cover > 0 && (
            <View
              style={[styles.cover, { height: rows.cover }]}
              pointerEvents="none"
              testID="demo.write.cover"
            />
          )}
        </View>
        <View style={styles.rule} />
        <View style={[styles.foot, { paddingBottom: footUnder }]} testID="demo.write.tools">
          <Pressable
            ref={insertRef}
            onPress={() => open('insert')}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('eventMessages.insert')}
            testID="demo.write.insert"
          >
            <MessageGlyph name="braces" size={mark} ink={tokens.colorAccent} weight={2.2} />
            <PillWords size={15} line={1.25} weight="semibold" ink={tokens.colorAccent}>
              {t('eventMessages.insert')}
            </PillWords>
          </Pressable>
          <Pressable
            onPress={() => {
              putKeysAway();
              act({ do: 'preview', on: true });
            }}
            onLayout={scheduled == null ? onLastTool : undefined}
            disabled={!previews}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('eventMessages.preview')}
            accessibilityState={{ disabled: !previews }}
            testID="demo.write.preview"
          >
            <KitMark
              name="eye"
              size={mark}
              ink={previews ? tokens.colorAccent : tokens.colorInkTertiary}
              weight={2.1}
            />
            <PillWords
              size={15}
              line={1.25}
              weight="semibold"
              ink={previews ? tokens.colorAccent : tokens.colorInkTertiary}
            >
              {t('eventMessages.preview')}
            </PillWords>
          </Pressable>
          {scheduled != null && (
            <Pressable
              ref={whenRef}
              onPress={() => open('when')}
              onLayout={onLastTool}
              style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t('eventMessages.changeWhen')}
              testID="demo.write.changeWhen"
            >
              <MessageGlyph name="clock" size={mark} ink={tokens.colorAccent} weight={2.1} />
              <PillWords
                size={15}
                line={1.25}
                weight="semibold"
                ink={tokens.colorAccent}
                style={styles.shrink}
              >
                {t('eventMessages.changeWhen')}
              </PillWords>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

/** The title over Close and Send, as tall as the band on one row, so that Send stays where it is as one takes the other's place. Where nothing leaves it room it is only heard. */
function TitleRow({
  title,
  titleRef,
  shown,
  onLaid,
}: {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  shown: boolean;
  onLaid: (event: LayoutChangeEvent) => void;
}) {
  const scale = Math.min(useTextScale(), FIELD_MOST);
  const high = 2 * bandHeights(scale, tokens.sizeHit).middle + tokens.spaceXs;
  const row = [styles.titleRow, { minHeight: high }];

  return (
    <>
      <Measured>
        <View style={row} onLayout={onLaid} testID="demo.write.titled.laid">
          <BarTitle titleLines={2} line={1.3}>
            {title}
          </BarTitle>
        </View>
      </Measured>
      <View style={shown ? row : styles.heard} testID="demo.write.titled">
        <BarTitle titleRef={titleRef} titleLines={2} line={1.3}>
          {title}
        </BarTitle>
      </View>
    </>
  );
}

function useFieldSize(): number {
  return 17 * Math.min(useTextScale(), FIELD_MOST);
}

function Row({
  at,
  ref,
  style = styles.row,
  children,
}: {
  at: string;
  ref?: Ref<ViewInstance>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <View {...useWhole(at)} {...(ref != null && { ref })} style={style}>
      {children}
    </View>
  );
}

function Body({ onPress, children }: { onPress: () => void; children: ReactNode }) {
  const { onLayout } = useWhole(MESSAGE);

  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      accessible={false}
      focusable={false}
      style={styles.body}
    >
      {children}
    </Pressable>
  );
}

/** One control for a screen reader, as the pill of a group is: who it goes to is in the name of what changes it. */
function ToOne({
  name,
  changeRef,
  onChange,
}: {
  name: string;
  changeRef: RefObject<ViewInstance | null>;
  onChange: () => void;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const { part, control } = useParts('to');
  const { onPress, onFocus, ...change } = control('line/change', onChange);
  const first = 17 * 1.3 * useTextScale();

  return (
    <View {...part('line')} style={stacked ? [styles.line, styles.lineStacked] : styles.oneLine}>
      <View
        {...part('line/one')}
        style={stacked ? styles.oneStacked : [styles.one, styles.grow]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="demo.write.to.one"
      >
        <Words size={15} line={1.3} ink={INK2} style={!stacked && styles.whole}>
          {t('eventMessages.to')}
        </Words>
        <View {...part('line/one/who')} style={!stacked && styles.shrink}>
          <Wording size={17} line={1.3} weight="semibold">
            {name}
          </Wording>
        </View>
      </View>
      <View {...change} style={stacked ? styles.change : [styles.atFirst, { height: first }]}>
        <LinkButton
          ref={changeRef}
          label={t('eventMessages.change')}
          spoken={story(t, 'changeOne', { name })}
          onPress={onPress}
          onFocus={onFocus}
          testID="demo.write.to.change"
        />
      </View>
    </View>
  );
}

/** Says who it goes to and the new count, once, when guests who could not be counted are counted again. */
function useCountedAgain(asOf: string | null, counts: boolean, said: string): void {
  const owed = useRef(false);

  useEffect(() => {
    if (asOf != null) owed.current = counts;
    if (asOf != null || !owed.current) return undefined;
    // The connection is back a render before its count is.
    const wait = setTimeout(() => {
      owed.current = false;
      readOut(said);
    }, 0);

    return () => clearTimeout(wait);
  }, [asOf, counts, said]);
}

function ToRow({
  flow,
  asOf,
  chipRef,
  onPress,
}: {
  flow: Flow;
  asOf: string | null;
  chipRef: RefObject<ViewInstance | null>;
  onPress: () => void;
}) {
  const speech = useSpeech();
  const { part, control } = useParts('to');
  const { t } = speech;
  const stacked = useStacked();
  const mark = useMarkSize(16);
  const { written, problem, saved } = flow;
  const count = writtenTo(flow).length;
  const open = flow.sheet === 'to';
  const word = chipWord(t, written.to, saved);
  const stale = written.to.kind === 'chosen' ? null : asOf;
  const counted =
    hasNoConditionYet(written.to) || mealsLost(flow) ? null : countLine(speech, count, stale);
  const all = written.to.kind === 'preset' && written.to.preset === 'all';
  const said = `${t('eventMessages.to')}: ${[word, counted?.said].filter(Boolean).join(', ')}`;
  useCountedAgain(asOf, counted != null && stale != null, said);
  const dated = !stacked && counted != null && stale != null && onEarlierDay(stale);

  return (
    <>
      <View
        {...part('line')}
        style={[styles.line, stacked && styles.lineStacked, dated && styles.wraps]}
      >
        <Words size={15} line={1.3} ink={INK2} style={!stacked && styles.whole}>
          {t('eventMessages.to')}
        </Words>
        <Pressable
          ref={chipRef}
          {...control('line/chip', onPress)}
          style={({ pressed }) => [
            styles.shrink,
            dated && styles.besideTo,
            PRESS_ROUND,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={said}
          accessibilityState={{ expanded: open }}
          testID="demo.write.to"
        >
          <View {...part('line/chip/pill')} style={styles.chip}>
            <View {...part('line/chip/pill/who')} style={styles.shrink}>
              <PillWords size={15} line={1.25} weight="semibold" ink={tokens.colorAccent}>
                {word}
              </PillWords>
            </View>
            <KitMark
              name={open ? 'up' : 'down'}
              size={mark}
              ink={tokens.colorAccent}
              weight={2.4}
            />
          </View>
        </Pressable>
        {counted != null && (
          <View {...part('line/who')} style={[styles.shrink, dated && styles.givesWay]}>
            <Facts
              facts={runOn(counted.shown, stale)}
              size={14}
              line={1.3}
              ink={INK2}
              figures
              testID="demo.write.count"
            />
          </View>
        )}
      </View>
      {counted != null && stale != null && (
        <Words
          {...part(RECOUNTS)}
          size={13}
          line={1.4}
          ink={INK2}
          accessible
          style={styles.recount}
          testID="demo.write.recounts"
        >
          {story(t, 'recounts')}
        </Words>
      )}
      {all && (
        <Words size={13} line={1.4} ink={INK2} accessible style={styles.scope}>
          {story(t, 'allScope')}
        </Words>
      )}
      {(problem === 'nobody' || problem === 'choose') && (
        <ErrorLine
          words={t(
            problem === 'nobody' ? 'eventMessages.nobodyMatches' : 'eventMessages.chooseOne',
          )}
          testID="demo.write.to.error"
        />
      )}
    </>
  );
}

/** In place of the count, and read out when Send is pressed and refused. */
function MealsRefused({ pressed }: { pressed: boolean }) {
  const { t } = useSpeech();
  const words = story(t, 'mealRefused');
  useEffect(() => {
    if (pressed) readOut(words);
  }, [pressed, words]);

  return <ErrorLine words={words} testID="demo.write.to.meals" />;
}

/** Fixed once a message is scheduled. An audience with no name of its own is a phrase that begins with To. */
function SavedTo({ flow, asOf }: { flow: Flow; asOf: string | null }) {
  const speech = useSpeech();
  const { t } = speech;
  const { to } = flow.written;
  const named = to.kind === 'preset' || to.kind === 'saved';
  const phrase = toLine(t, to, flow.saved, nameAlone(flow));
  const lost = mealsLost(flow);
  const count = lost ? null : countLine(speech, writtenTo(flow).length, asOf);
  const word = chipWord(t, to, flow.saved);
  const filtered = to.kind === 'filter';
  const said = named
    ? `${t('eventMessages.to')}: ${[word, count?.said].filter(Boolean).join(', ')}`
    : [phrase.said, ...(filtered && count != null ? [count.said] : [])].join('. ');
  useCountedAgain(asOf, count != null && (named || filtered), said);

  return (
    <Fixed
      row="to"
      label={named ? t('eventMessages.to') : null}
      facts={[
        named ? word : phrase.shown,
        ...(count != null && (named || filtered) ? runOn(count.shown, asOf) : []),
      ]}
      said={said}
      testID="demo.write.to.saved"
    />
  );
}

function Fixed({
  row,
  label,
  facts,
  said = `${label ?? ''}: ${facts.join(', ')}`,
  testID,
}: {
  row: 'to' | 'by';
  label: string | null;
  facts: readonly string[];
  said?: string;
  testID: string;
}) {
  const stacked = useStacked();
  const { part } = useParts(row);

  return (
    <HeardAsOne
      {...part('line')}
      said={said}
      style={[styles.fixed, stacked && styles.lineStacked]}
      testID={testID}
    >
      {label != null && (
        <Words size={15} line={1.3} ink={INK2}>
          {label}
        </Words>
      )}
      <View {...part(row === 'to' ? 'line/who' : 'line/how')} style={styles.shrink}>
        <Facts facts={facts} size={16} line={1.3} weight="semibold" figures />
      </View>
    </HeardAsOne>
  );
}

function By({ flow, act }: { flow: Flow; act: (one: Act) => void }) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  const mark = useMarkSize(16);
  const { part, control } = useParts('by');
  const { channels } = flow.written;
  const audience = writtenTo(flow);
  const planned = mealsLost(flow)
    ? []
    : plannedLines(speech, planOf(audience, channels), channels, excludedFrom(audience, channels));
  const reaches = deliveryLine(speech, channels, nameAlone(flow) != null);
  const press = (channel: Channel) =>
    act({
      do: 'write',
      part: {
        channels: channels.includes(channel)
          ? channels.filter((one) => one !== channel)
          : [...channels, channel],
      },
    });

  return (
    <>
      {flow.scheduled != null ? (
        <Fixed
          row="by"
          label={story(t, 'by')}
          facts={[channelNames(speech, channels)]}
          testID="demo.write.by.saved"
        />
      ) : (
        <View {...part('line')} style={[styles.line, styles.wraps, stacked && styles.lineStacked]}>
          <Words size={15} line={1.3} ink={INK2}>
            {story(t, 'by')}
          </Words>
          {CHANNELS.map((channel) => (
            <ChannelChip
              key={channel}
              {...control(`line/${channel}`, () => press(channel))}
              word={channelWord(t, channel)}
              on={channels.includes(channel)}
              testID={`demo.write.by.${channel}`}
            />
          ))}
        </View>
      )}
      <View style={[styles.delivery, flow.scheduled != null && styles.deliveryFixed]}>
        <AtFirstLine on words={14} line={1.4} mark={mark}>
          <MessageGlyph name="page" size={mark} ink={tokens.colorInk} weight={2.1} />
        </AtFirstLine>
        <View style={styles.grow}>
          <Words
            size={14}
            line={1.4}
            weight="semibold"
            accessible
            accessibilityLabel={reaches}
            testID="demo.write.delivery"
          >
            {unbroken(reaches)}
          </Words>
          {planned.map((line) => (
            <Words
              key={line.shown}
              size={13}
              line={1.45}
              ink={INK2}
              figures
              accessible
              accessibilityLabel={line.said}
            >
              {line.shown}
            </Words>
          ))}
        </View>
      </View>
    </>
  );
}

function TitleField({
  flow,
  act,
  stacked,
  bodyRef,
}: {
  flow: Flow;
  act: (one: Act) => void;
  stacked: boolean;
  bodyRef: RefObject<TextInputInstance | null>;
}) {
  const { t } = useSpeech();
  const field = useRef<TextInputInstance>(null);
  const size = useFieldSize();
  const bring = useBring('title');
  const empty = flow.written.title === '';

  return (
    <Pressable
      onPress={() => field.current?.focus()}
      accessible={false}
      focusable={false}
      style={[styles.line, styles.titleLine, stacked && styles.lineStacked]}
    >
      <Words size={15} line={1.3} ink={INK2}>
        {story(t, 'title')}
      </Words>
      <View style={stacked ? styles.titleStacked : styles.grow}>
        {empty && (
          <FieldHint size={size} ink={tokens.colorInkTertiary} words={t('eventForm.optional')} />
        )}
        <TextField
          ref={field}
          value={flow.written.title}
          onChangeText={(title) => act({ do: 'write', part: { title } })}
          wrong={flow.problem === 'title'}
          autoCapitalize="sentences"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => bodyRef.current?.focus()}
          onFocus={bring}
          allowFontScaling={false}
          accessibilityLabel={`${story(t, 'title')}, ${t('eventForm.optional')}`}
          style={[styles.title, { fontSize: size }, !empty && styles.titleWritten]}
          testID="demo.write.title"
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  gone: { display: 'none' },
  shrink: { flexShrink: 1, minWidth: 0 },
  whole: { flexShrink: 0 },
  besideTo: { maxWidth: '80%' },
  givesWay: { flexGrow: 1, flexBasis: '44%' },
  pressed: { opacity: tokens.opacityPressed },
  box: { flex: 1, minWidth: 0, backgroundColor: tokens.colorCard },
  rule: { height: 1, backgroundColor: RULE },
  titleRow: { justifyContent: 'center', paddingVertical: 4, paddingHorizontal: SIDE },
  heard: { position: 'absolute', top: 0, left: 0, width: 1, height: 1, overflow: 'hidden' },
  cover: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: tokens.colorCard,
  },
  row: {
    paddingVertical: 10,
    paddingHorizontal: SIDE,
    borderBottomWidth: 1,
    borderBottomColor: RULE,
  },
  titleLine: { marginVertical: -3 },
  line: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10 },
  wraps: { flexWrap: 'wrap' },
  lineStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  oneLine: { minHeight: 36, flexDirection: 'row', gap: 10, paddingVertical: 6.5 },
  atFirst: { justifyContent: 'center', top: 1 },
  one: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  oneStacked: { alignSelf: 'stretch', gap: 6 },
  change: { marginVertical: -4 },
  event: { textAlign: 'center' },
  eventInside: { paddingTop: 10, paddingHorizontal: SIDE },
  barOne: { paddingTop: 6, paddingBottom: 9, paddingHorizontal: SIDE },
  fixed: { minHeight: 27, flexDirection: 'row', alignItems: 'center', gap: 10 },
  refused: { paddingTop: 10, paddingHorizontal: SIDE },
  chip: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingLeft: 14,
    paddingRight: 10,
    borderWidth: 1,
    borderColor: '#DBD4FC',
    borderRadius: 20,
    backgroundColor: tokens.colorAccentTint,
  },
  scope: { marginTop: 8 },
  recount: { marginTop: 10 },
  delivery: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 7 },
  deliveryFixed: { marginTop: 9.5, marginBottom: 2 },
  title: {
    minHeight: 38,
    paddingVertical: 4,
    paddingHorizontal: 0,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  titleStacked: { alignSelf: 'stretch' },
  titleWritten: { fontWeight: '600' },
  body: { flexGrow: 1, paddingHorizontal: SIDE, minHeight: 66, paddingTop: 9 },
  foot: {
    paddingHorizontal: SIDE,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 24,
  },
  tool: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7 },
});
