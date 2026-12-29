import { MESSAGE_MAXIMUM, SUBJECT_MAXIMUM } from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { MessageGlyph } from '../../components/MessageMarks.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { putKeysAway, useKeysUp } from '../../components/keyboardWatch.ts';
import { readOut } from '../../components/ReadOut.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { FieldBox, KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { FieldHint } from '../FieldHint.tsx';
import { onEarlierDay } from '../guestList/guestListRules.ts';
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
import { MessageField, lineOf } from './WriteField.tsx';
import { type BodyHandle, LayerBody, useKeysAtFoot, useWholeWindow } from './WriteLayer.tsx';
import {
  BarPill,
  ErrorLine,
  HelpLine,
  LinkButton,
  PRESS_ROUND,
  RULE,
  SheetBar,
  TickBox,
} from './WriteParts.tsx';
import { MessagePreview } from './WritePreview.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { type Act, type Flow, maySend, nameAlone, writtenTo } from './writeFlow.ts';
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
  toOne,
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
const UNDER_WORDS = 13;
const LINES_IN_SIGHT = 2;
/** Up to this much, larger words stay on one line of the box; past it the box is mostly one field. */
const FIELD_MOST = 2;

export type Openers = Readonly<
  Record<'chipRef' | 'insertRef' | 'whenRef' | 'sendRef' | 'asRef', RefObject<ViewInstance | null>>
>;

/** The box a message is written in: a sheet's inside on a phone, the pane beside the list on an iPad. */
export function Composer({
  flow,
  act,
  asOf,
  typing,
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
  typing: boolean;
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
  const [short, setShort] = useState(0);
  const box = useRef<ViewInstance>(null);
  const content = useRef<BodyHandle>(null);
  const notice = useRef<ViewInstance>(null);
  const keysUp = useKeysUp();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const keys = useKeysAtFoot(phone ? 0 : short);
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
  const who = barLine(speech, written.to, flow.saved, writtenTo(flow).length, one, asOf);
  const wideWho = one != null || (asOf != null && who.length > 1);
  const named = layout !== 'landscape';
  const place = useRef({ y: 0, toRow: 0, toLine: Infinity });
  const [toGone, setToGone] = useState(false);
  const fit = `${who.join()} ${size}`;
  const [unfit, setUnfit] = useState<string | null>(null);
  // One that came and went would move the page, and Android would then bring the message back into sight and a screen reader with it.
  const reader = useScreenReaderOn();
  const naming = phone && keysUp && (toGone || reader) && !previewing && unfit !== fit;
  const placed = (part: Partial<typeof place.current>) => {
    Object.assign(place.current, part);
    const { y, toRow, toLine } = place.current;
    setToGone(y >= toRow + toLine);
  };
  const clear = phone ? bottom - 14 : bottom;
  const footUnder = keys > 0 ? Math.max(0, clear - keys) : Math.max(clear, 4);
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

  return (
    <View
      ref={box}
      onLayout={() =>
        box.current?.measureInWindow((_x, y, _width, tall) =>
          setShort(height - (y - origin) - tall),
        )
      }
      style={[styles.box, { paddingBottom: keys }]}
      testID="demo.write.composer"
    >
      <SheetBar
        title={
          previewing
            ? t('eventMessages.preview')
            : isBlank(written.title) || scheduled == null
              ? t('eventMessages.newMessage')
              : written.title
        }
        titleRef={titleRef}
        titleLines={2}
        event={
          named && !stacked && <EventLine style={[styles.event, { paddingTop: phone ? 2 : 10 }]} />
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
        <LayerBody
          handle={content}
          foot={12}
          onScrolled={(y) => placed({ y })}
          onSized={(room) => {
            if (naming && room < LINES_IN_SIGHT * lineOf(size)) setUnfit(fit);
          }}
          testID="demo.write.composer.body"
        >
          {named && stacked && (
            <View style={styles.eventInside}>
              <EventLine />
            </View>
          )}
          {scheduled?.goesAt != null && (
            <Row>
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
            <View key={flow.refusals} ref={notice} collapsable={false} style={styles.refused}>
              <Notice
                kind="fail"
                words={t('eventMessages.notSavedOffline')}
                testID="demo.write.edit.refused"
              />
            </View>
          )}
          <View
            ref={toRef}
            collapsable={false}
            onLayout={({ nativeEvent }) => placed({ toRow: nativeEvent.layout.y })}
          >
            {scheduled == null && one != null ? (
              <ToOne
                name={one}
                changeRef={chipRef}
                onChange={() => open('to')}
                onLine={(toLine) => placed({ toLine })}
              />
            ) : scheduled == null ? (
              <ToRow
                flow={flow}
                asOf={asOf}
                chipRef={chipRef}
                onPress={() => open('to')}
                onLine={(toLine) => placed({ toLine })}
              />
            ) : (
              <SavedTo flow={flow} asOf={asOf} onLine={(toLine) => placed({ toLine })} />
            )}
          </View>
          <ByRow flow={flow} act={act} />
          <Row>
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
          <Pressable
            onPress={() => bodyRef.current?.focus()}
            accessible={false}
            focusable={false}
            style={styles.body}
          >
            <FieldBox>
              <MessageField
                t={t}
                wire={written.wire}
                wrong={problem === 'message'}
                size={size}
                fieldRef={bodyRef}
                caretRef={caretRef}
                onWire={(wire) => act({ do: 'write', part: { wire } })}
              />
              {problem === 'message' && (
                <ErrorLine
                  words={t('eventMessages.messageTooLong', { count: MESSAGE_MAXIMUM })}
                  testID="demo.write.body.error"
                />
              )}
            </FieldBox>
          </Pressable>
        </LayerBody>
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
            disabled={!ready}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('eventMessages.preview')}
            accessibilityState={{ disabled: !ready }}
            testID="demo.write.preview"
          >
            <KitMark
              name="eye"
              size={mark}
              ink={ready ? tokens.colorAccent : tokens.colorInkTertiary}
              weight={2.1}
            />
            <PillWords
              size={15}
              line={1.25}
              weight="semibold"
              ink={ready ? tokens.colorAccent : tokens.colorInkTertiary}
            >
              {t('eventMessages.preview')}
            </PillWords>
          </Pressable>
          {scheduled != null && (
            <Pressable
              ref={whenRef}
              onPress={() => open('when')}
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

function useFieldSize(): number {
  return 17 * Math.min(useTextScale(), FIELD_MOST);
}

function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

function ToOne({
  name,
  changeRef,
  onChange,
  onLine,
}: {
  name: string;
  changeRef: RefObject<ViewInstance | null>;
  onChange: () => void;
  onLine: (ends: number) => void;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const first = 17 * 1.3 * useTextScale();

  return (
    <Row>
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          onLine(layout.y + layout.height - (stacked ? 0 : UNDER_WORDS))
        }
        style={stacked ? [styles.line, styles.lineStacked] : styles.oneLine}
      >
        <View
          style={stacked ? styles.oneStacked : [styles.one, styles.grow]}
          accessible
          accessibilityLabel={toOne(t, name)}
          testID="demo.write.to.one"
        >
          <Words size={15} line={1.3} ink={INK2} style={!stacked && styles.whole}>
            {t('eventMessages.to')}
          </Words>
          <Wording size={17} line={1.3} weight="semibold" style={!stacked && styles.shrink}>
            {name}
          </Wording>
        </View>
        <View style={stacked ? styles.change : [styles.atFirst, { height: first }]}>
          <LinkButton
            ref={changeRef}
            label={t('eventMessages.change')}
            onPress={onChange}
            testID="demo.write.to.change"
          />
        </View>
      </View>
    </Row>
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
  onLine,
}: {
  flow: Flow;
  asOf: string | null;
  chipRef: RefObject<ViewInstance | null>;
  onPress: () => void;
  onLine: (ends: number) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  const mark = useMarkSize(16);
  const { written, problem, saved } = flow;
  const count = writtenTo(flow).length;
  const open = flow.sheet === 'to';
  const word = chipWord(t, written.to, saved);
  const stale = written.to.kind === 'chosen' ? null : asOf;
  const counted = hasNoConditionYet(written.to) ? null : countLine(speech, count, stale);
  const all = written.to.kind === 'preset' && written.to.preset === 'all';
  const said = `${t('eventMessages.to')}: ${[word, counted?.said].filter(Boolean).join(', ')}`;
  useCountedAgain(asOf, counted != null && stale != null, said);
  const dated = !stacked && counted != null && stale != null && onEarlierDay(stale);

  return (
    <Row>
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          onLine(layout.y + layout.height - (stacked ? 0 : UNDER_WORDS))
        }
        style={[styles.line, stacked && styles.lineStacked, dated && styles.wraps]}
      >
        <Words size={15} line={1.3} ink={INK2} style={!stacked && styles.whole}>
          {t('eventMessages.to')}
        </Words>
        <Pressable
          ref={chipRef}
          onPress={onPress}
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
          <View style={styles.chip}>
            <PillWords
              size={15}
              line={1.25}
              weight="semibold"
              ink={tokens.colorAccent}
              style={styles.shrink}
            >
              {word}
            </PillWords>
            <KitMark
              name={open ? 'up' : 'down'}
              size={mark}
              ink={tokens.colorAccent}
              weight={2.4}
            />
          </View>
        </Pressable>
        {counted != null && (
          <View style={[styles.shrink, dated && styles.givesWay]}>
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
    </Row>
  );
}

/** Fixed once a message is scheduled. An audience with no name of its own is a phrase that begins with To. */
function SavedTo({
  flow,
  asOf,
  onLine,
}: {
  flow: Flow;
  asOf: string | null;
  onLine: (ends: number) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const { to } = flow.written;
  const named = to.kind === 'preset' || to.kind === 'saved';
  const phrase = toLine(t, to, flow.saved, nameAlone(flow));
  const count = countLine(speech, writtenTo(flow).length, asOf);
  const word = chipWord(t, to, flow.saved);
  const filtered = to.kind === 'filter';
  const said = named
    ? `${t('eventMessages.to')}: ${word}, ${count.said}`
    : [phrase.said, ...(filtered ? [count.said] : [])].join('. ');
  useCountedAgain(asOf, named || filtered, said);

  return (
    <Row>
      <Fixed
        label={named ? t('eventMessages.to') : null}
        facts={[
          named ? word : phrase.shown,
          ...(named || filtered ? runOn(count.shown, asOf) : []),
        ]}
        said={said}
        onLine={onLine}
        testID="demo.write.to.saved"
      />
    </Row>
  );
}

function Fixed({
  label,
  facts,
  said = `${label ?? ''}: ${facts.join(', ')}`,
  onLine,
  testID,
}: {
  label: string | null;
  facts: readonly string[];
  said?: string;
  onLine?: (ends: number) => void;
  testID: string;
}) {
  const stacked = useStacked();

  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => onLine?.(layout.y + layout.height)}
      style={[styles.fixed, stacked && styles.lineStacked]}
      accessible
      accessibilityLabel={said}
      testID={testID}
    >
      {label != null && (
        <Words size={15} line={1.3} ink={INK2}>
          {label}
        </Words>
      )}
      <Facts facts={facts} size={16} line={1.3} weight="semibold" figures />
    </View>
  );
}

function ByRow({ flow, act }: { flow: Flow; act: (one: Act) => void }) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  const mark = useMarkSize(16);
  const { channels } = flow.written;
  const audience = writtenTo(flow);
  const planned = plannedLines(
    speech,
    planOf(audience, channels),
    channels,
    excludedFrom(audience, channels),
  );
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
    <Row>
      {flow.scheduled != null ? (
        <Fixed
          label={story(t, 'by')}
          facts={[channelNames(speech, channels)]}
          testID="demo.write.by.saved"
        />
      ) : (
        <View style={[styles.line, styles.wraps, stacked && styles.lineStacked]}>
          <Words size={15} line={1.3} ink={INK2}>
            {story(t, 'by')}
          </Words>
          {CHANNELS.map((channel) => {
            const on = channels.includes(channel);

            return (
              <Pressable
                key={channel}
                onPress={() => press(channel)}
                hitSlop={{ top: 2, bottom: 2 }}
                style={({ pressed }) => [
                  styles.channel,
                  on && styles.channelOn,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="checkbox"
                accessibilityLabel={channelWord(t, channel)}
                accessibilityState={{ checked: on }}
                testID={`demo.write.by.${channel}`}
              >
                <TickBox on={on} small />
                <PillWords
                  size={14}
                  line={1.25}
                  weight="semibold"
                  ink={on ? tokens.colorAccent : tokens.colorInk}
                >
                  {channelWord(t, channel)}
                </PillWords>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={[styles.delivery, flow.scheduled != null && styles.deliveryFixed]}>
        <AtFirstLine on words={14} line={1.4} mark={mark}>
          <MessageGlyph name="page" size={mark} ink={tokens.colorInk} weight={2.1} />
        </AtFirstLine>
        <View style={styles.grow}>
          <Words size={14} line={1.4} weight="semibold" accessible testID="demo.write.delivery">
            {deliveryLine(speech, channels, nameAlone(flow) != null)}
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
    </Row>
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
  channel: {
    minHeight: 43,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: 12,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  channelOn: { borderColor: '#DBD4FC', backgroundColor: tokens.colorAccentTint },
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
