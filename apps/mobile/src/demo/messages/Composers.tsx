import {
  type ReactNode,
  type Ref,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { useLocalSearchParams } from 'expo-router';

import { ReadOutAlertLine } from '../../components/AlertLine.tsx';
import {
  FieldError,
  TextField,
  type TextFieldProps,
  focusChecked,
} from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { MiniTo, ToChip } from '../../components/messages/ComposerAudience.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { DeliveryMark, MessageGlyph } from './MessageMarks.tsx';
import {
  type Draft,
  headNamesOf,
  MESSAGE_MOST,
  type NoticeCost,
  SUBJECT_MOST,
  draftChip,
  followChip,
  matchesNobody,
  reachLines,
} from './MessagesModel.ts';
import { formatCount, piecesOf } from './MessagesSample.ts';
import { fieldHint, typedBraces } from './PreviewModel.ts';
import { PW } from './PreviewWords.ts';
import { keepWhole, outsideToken, tokenText } from './TokenText.ts';
import {
  ANSWER_SENDS_MS,
  FIELD_MOST,
  type UseAnswerState,
  fieldMostWithNote,
  opensPicker,
} from './UseAnswer.ts';
import { AnswerNote, UseAnswer } from './UseAnswerParts.tsx';
import { useAnswerPicker } from './useAnswerPicker.ts';
import { answerWordsIn } from './UseAnswerWords.ts';
import { ChannelReach, InsteadLine, SmsNames } from './WhatsAppParts.tsx';
import { CHANNEL_IN_LINE, CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';

const INK2 = tokens.colorInkSecondary;

export function SendButton({
  on,
  onPress,
  why = null,
  ref,
  testID,
}: {
  on: boolean;
  onPress?: (() => void) | undefined;
  why?: string | null | undefined;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={on ? onPress : undefined}
      disabled={!on}
      style={({ pressed }) => [styles.send, !on && styles.sendOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={why == null ? W.send : `${W.send}, ${why}`}
      accessibilityState={{ disabled: !on }}
      testID={testID}
    >
      <MessageGlyph
        name="send"
        size={20}
        ink={on ? tokens.colorInkOnDark : tokens.colorInkTertiary}
        weight={2.4}
      />
    </Pressable>
  );
}

export function ChannelTick({
  channel,
  on,
  onPress,
  off = false,
  testID,
}: {
  channel: ChannelKey;
  on: boolean;
  onPress: () => void;
  off?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.tick,
        on ? styles.tickOn : styles.tickOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={CHANNEL_WORD[channel]}
      accessibilityState={{ checked: on, disabled: off }}
      testID={testID}
    >
      {on && <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />}
      <Text
        size={14}
        weight="semibold"
        accessible={false}
        style={on ? styles.accent : styles.secondary}
      >
        {CHANNEL_WORD[channel]}
      </Text>
    </Pressable>
  );
}

/** Writing to many: To and its chip, then the ticks that choose only where Soirely's notice goes. */
export function ToHead({
  draft,
  picking,
  locked = false,
  held = false,
  toRef,
  onTo,
  onChannel,
}: {
  draft: Draft;
  picking: boolean;
  locked?: boolean;
  held?: boolean;
  toRef?: Ref<ViewInstance> | undefined;
  onTo: () => void;
  onChannel: (key: ChannelKey) => void;
}) {
  const lines = reachLines(draft);
  const instead = matchesNobody(draft) ? null : lines.instead;
  const toWord = (
    <View style={styles.toWord}>
      <Text size={14} weight="semibold" style={styles.secondary}>
        {W.to}
      </Text>
    </View>
  );

  // A follow-up goes by email and chooses no channel, so its head is To alone, as the product's (sc-129290).
  if (locked)
    return (
      <View style={styles.headRow}>
        {toWord}
        <ToChip ref={toRef} text={followChip(draft)} toWord={W.to} />
      </View>
    );

  return (
    <View style={styles.head}>
      <View style={styles.headRow}>
        {toWord}
        <ToChip
          ref={toRef}
          text={draftChip(draft)}
          toWord={W.to}
          onPress={onTo}
          off={held}
          open={picking}
        />
        {matchesNobody(draft) && (
          <View style={styles.nobody} testID="messages.nobody">
            <Glyph name="info" size={15} ink={INK2} weight={2.2} />
            <Text size={14} weight="semibold" style={styles.secondary}>
              {W.nobodyMatches}
            </Text>
          </View>
        )}
      </View>
      {draft.toRefused?.at === 'to' && (
        <ReadOutAlertLine text={draft.toRefused.words} testID="messages.toRefused" />
      )}
      <View style={styles.headRow}>
        <View style={styles.byWord}>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {W.letThemKnowBy}
          </Text>
        </View>
        <View style={styles.ticks}>
          {(['email', 'sms', 'wa'] as const).map((key) => (
            <ChannelTick
              key={key}
              channel={key}
              on={draft.channels[key]}
              onPress={() => onChannel(key)}
              off={held}
              testID={`messages.channel.${key}`}
            />
          ))}
        </View>
      </View>
      {draft.channels.sms && !matchesNobody(draft) && (
        <ChannelReach channel="sms" line={lines.sms} />
      )}
      <SmsNames names={headNamesOf(draft)} />
      {draft.channels.wa && <ChannelReach channel="wa" line={lines.wa} />}
      {instead != null && <InsteadLine line={instead} />}
    </View>
  );
}

/** Set on a phone on its side, where the page scrolls to the composer (sc-199878). */
export const SendBeside = createContext<{
  /** With the keys up, Send stands beside the composer instead of in its last row. */
  beside: boolean;
  /** Takes how much of the composer is under its message, and the composer's height. */
  onUnder: (under: number, composer: number) => void;
  onSubjectFocus: () => void;
} | null>(null);

/** The one composer, open to write to many: the Subject over a hairline, the words, then Insert, Preview and Send. */
export function NewComposer({
  draft,
  tools = true,
  autoFocus = false,
  locale = 'en-US',
  subjectRef,
  bodyRef,
  sendRef,
  insertRef,
  onSubject,
  onBody,
  onCaret,
  onInsert,
  onPreview,
  previewOff,
  onSend,
  onConfirm,
  editing,
  held = false,
}: {
  draft: Draft;
  tools?: boolean;
  /** sc-134695: read in full ink, not typed in, while Soirely answers the check. */
  held?: boolean;
  autoFocus?: boolean;
  locale?: string;
  subjectRef?: RefObject<TextInputInstance | null>;
  bodyRef?: RefObject<TextInputInstance | null>;
  sendRef?: Ref<ViewInstance> | undefined;
  insertRef?: Ref<ViewInstance> | undefined;
  onSubject: (text: string) => void;
  onBody: (text: string) => void;
  onCaret?: (at: number) => void;
  onInsert?: () => void;
  onPreview?: () => void;
  /** Why Preview is not offered, said beside it. */
  previewOff?: string | undefined;
  onSend?: () => void;
  /** A follow-up's open check on a phone: the keyboard's Go confirms it, as in the app. */
  onConfirm?: (() => void) | undefined;
  editing?: { onChangeWhen: () => void; onSave: () => void } | undefined;
}) {
  const [focused, setFocused] = useState(0);
  const [room, setRoom] = useState<number | null>(null);
  const [needs, setNeeds] = useState<number | null>(null);
  // Beside Send only on one line; otherwise under the row whole, so no word breaks (sc-32077).
  const pageLineBeside = room == null || needs == null || needs <= room;
  const sendBeside = useContext(SendBeside);
  const laid = useRef({ height: 0, toolsAt: 0 });
  const tellUnder = useCallback(
    () => sendBeside?.onUnder(laid.current.height - laid.current.toolsAt, laid.current.height),
    [sendBeside],
  );
  useLayoutEffect(tellUnder, [tellUnder]);
  const on = draft.body.trim() !== '';
  const most = (count: number) => new Intl.NumberFormat(locale).format(count);
  const subjectOver = draft.over.includes('subject');
  const bodyOver = draft.over.includes('body');
  const focus = {
    onFocus: () => setFocused((count) => count + 1),
    onBlur: () => setFocused((count) => Math.max(count - 1, 0)),
  };

  return (
    <View
      style={[styles.composer, focused > 0 && styles.composerOn]}
      onLayout={(event) => {
        laid.current.height = event.nativeEvent.layout.height;
        tellUnder();
      }}
    >
      <View style={styles.subjectRow}>
        <TextField
          {...focus}
          onFocus={() => {
            focus.onFocus();
            sendBeside?.onSubjectFocus();
          }}
          ref={subjectRef}
          submitting={held}
          wrong={subjectOver}
          value={draft.subject}
          onChangeText={onSubject}
          placeholder={W.subject}
          autoCorrect
          spellCheck
          autoCapitalize="sentences"
          returnKeyType={onConfirm == null ? 'next' : 'go'}
          submitBehavior={onConfirm == null ? undefined : 'submit'}
          onSubmitEditing={onConfirm}
          style={[styles.bare, styles.subject]}
          accessibilityLabel={W.subject}
          testID="messages.subject"
        />
        {subjectOver && (
          <View style={styles.bodyError}>
            <FieldError message={say.subjectTooLong(most(SUBJECT_MOST))} />
          </View>
        )}
      </View>
      <TokenField
        {...focus}
        wrong={bodyOver}
        text={draft.body}
        fieldRef={bodyRef}
        submitting={held}
        onText={onBody}
        onCaret={onCaret}
        placeholder={W.writeToGuests}
        multiline
        returnKeyType={onConfirm == null ? undefined : 'go'}
        submitBehavior={onConfirm == null ? undefined : 'submit'}
        onSubmitEditing={onConfirm}
        autoFocus={autoFocus}
        autoCorrect
        spellCheck
        autoCapitalize="sentences"
        style={[styles.bare, styles.body]}
        label={W.message}
        testID="messages.body"
      />
      {bodyOver && (
        <View style={styles.bodyError}>
          <FieldError message={say.messageTooLong(most(MESSAGE_MOST))} />
        </View>
      )}
      {typedBraces(draft.body) && (
        <View style={styles.bodyError}>
          <Text
            size={tokens.typeSmall.size}
            style={[styles.secondary, styles.bracesWords]}
            accessible={false}
            importantForAccessibility="no"
            testID="messages.braces"
          >
            {PW.braces}
          </Text>
        </View>
      )}
      {draft.toRefused?.at === 'send' && (
        <ReadOutAlertLine text={draft.toRefused.words} testID="messages.sendRefused" />
      )}
      {tools && (
        <View
          style={[styles.tools, editing != null && styles.toolsWrap]}
          onLayout={(event) => {
            laid.current.toolsAt = event.nativeEvent.layout.y;
            tellUnder();
          }}
        >
          <TextAction
            ref={insertRef}
            label={W.insert}
            renderMark={(ink) => <MessageGlyph name="braces" size={17} ink={ink} weight={2.1} />}
            onPress={onInsert ?? (() => undefined)}
            testID="messages.insert"
          />
          <TextAction
            label={W.preview}
            glyph="eye"
            onPress={onPreview ?? (() => undefined)}
            off={!on || previewOff != null || matchesNobody(draft)}
            testID="messages.preview"
          />
          {editing == null ? (
            <>
              <View
                style={styles.grow}
                onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
              >
                {pageLineBeside && (
                  <Text size={13} weight="medium" style={[styles.secondary, styles.goes]}>
                    {W.goesOnTheirPage}
                  </Text>
                )}
              </View>
              {sendBeside?.beside !== true && (
                <SendButton ref={sendRef} on={on} onPress={onSend} testID="messages.send" />
              )}
            </>
          ) : (
            <>
              <TextAction
                label={W.changeWhen}
                glyph="clock"
                onPress={editing.onChangeWhen}
                testID="messages.changeWhen"
              />
              <View style={styles.saveAt}>
                <Pill
                  label={W.save}
                  height={tokens.sizeHit}
                  full={false}
                  kind={on ? 'primary' : 'off'}
                  onPress={editing.onSave}
                  testID="messages.saveScheduled"
                />
              </View>
            </>
          )}
        </View>
      )}
      {tools && editing == null && !pageLineBeside && (
        <Text
          size={13}
          weight="medium"
          style={[styles.secondary, styles.goes]}
          testID="messages.goesUnder"
        >
          {W.goesOnTheirPage}
        </Text>
      )}
      {tools && editing == null && (
        <MeasuredWords
          words={[W.goesOnTheirPage]}
          size={13}
          weight="medium"
          onWidth={(_, width) => setNeeds(width)}
        />
      )}
      {tools && previewOff != null && (
        <View style={styles.previewOff} testID="messages.previewOff">
          <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
          <Text
            size={13.5}
            weight="medium"
            style={[styles.secondary, styles.grow, styles.previewOffWords]}
          >
            {previewOff}
          </Text>
        </View>
      )}
    </View>
  );
}

/** The words, each inserted token one run: taken whole, the caret kept at its edges. */
function TokenField({
  label,
  text,
  fieldRef,
  onText,
  onCaret,
  ...rest
}: Omit<TextFieldProps, 'value' | 'onChangeText' | 'children' | 'accessibilityLabel'> & {
  label: string;
  text: string;
  fieldRef?: RefObject<TextInputInstance | null> | undefined;
  onText: (text: string) => void;
  onCaret?: ((at: number) => void) | undefined;
}) {
  const own = useRef<TextInputInstance>(null);
  const field = fieldRef ?? own;
  const caretTo = useRef<number | null>(null);
  const latest = useRef(text);
  const backspace = useRef(false);
  const pieces = piecesOf(text);
  const named = [...new Set(pieces.filter((piece) => piece.token).map((piece) => piece.text))];

  useLayoutEffect(() => {
    latest.current = text;
  }, [text]);

  useEffect(() => {
    const at = caretTo.current;
    if (at == null) return;
    caretTo.current = null;
    field.current?.setSelection(at, at);
  }, [text, field]);

  return (
    <TextField
      {...rest}
      ref={field}
      accessibilityLabel={label}
      onKeyPress={(event) => {
        backspace.current = event.nativeEvent.key === 'Backspace';
      }}
      onChangeText={(next) => {
        const kept = keepWhole(latest.current, next, backspace.current);
        backspace.current = false;
        latest.current = kept.text;
        if (kept.text !== next) caretTo.current = kept.caret;
        onText(kept.text);
      }}
      onSelectionChange={(event) => {
        const { start, end } = event.nativeEvent.selection;
        const from = outsideToken(latest.current, start);
        const to = outsideToken(latest.current, end);
        if (from !== start || to !== end) field.current?.setSelection(from, to);
        onCaret?.(to);
      }}
      accessibilityHint={fieldHint(named, typedBraces(text))}
    >
      {pieces.map((piece, at) =>
        piece.token ? (
          <Text key={at} size={16} weight="semibold" style={styles.tokenRun}>
            {tokenText(piece.text)}
          </Text>
        ) : (
          piece.text
        ),
      )}
    </TextField>
  );
}

/** What goes over the answer field: where the answer goes, how the guest is told and what that costs, or why not. */
export type AnswerLinesProps = {
  name: string;
  channel: ChannelKey;
  /** sc-3976: the 24 hours closed over the line, a refusal in its place, a quiet-hours wait under the cost, and Ask an owner for the app's line. */
  notice?: {
    closed?: ReactNode;
    refused?: ReactNode;
    quiet?: string | null;
    ask?: ReactNode;
    line?: string;
  };
  cost?: NoticeCost | null;
  others?: readonly ChannelKey[];
  onTellBy?: (channel: ChannelKey) => void;
};

/** True where the transcript draws the answer's lines, so the answer box leaves them out (sc-190829). */
export const AnswerLinesInStream = createContext(false);

/** What a guest's transcript and composer share under the name (sc-224271). */
export const AnswerRoom = createContext<{
  height: number;
  keysUp: boolean;
  /** One scroll holds both, so the lines over the limit's line can scroll away. */
  scrolls: boolean;
} | null>(null);

export function AnswerLines({
  name,
  channel,
  cost = null,
  others = [],
  onTellBy,
  notice = {},
}: AnswerLinesProps) {
  return (
    <>
      {notice.closed}
      {notice.refused ?? (
        <View style={styles.answerLine}>
          <View style={styles.markTop}>
            <MessageGlyph name="page" size={15} ink={INK2} />
          </View>
          <View style={[styles.grow, styles.lines]}>
            <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
              {notice.line ?? say.answerLine(name, CHANNEL_IN_LINE[channel])}
            </Text>
            {cost != null && !cost.waits && (
              <Text
                size={13.5}
                weight="medium"
                style={[styles.secondary, styles.line]}
                testID="messages.answer.cost"
              >
                {say.noticeCost(cost.channel, cost.credits, formatCount(cost.after))}
              </Text>
            )}
          </View>
        </View>
      )}
      {notice.quiet != null && (
        <View style={[styles.answerLine, styles.quiet]} testID="messages.answer.quiet">
          <View style={styles.markTop}>
            <DeliveryMark mark="sending" side={15} />
          </View>
          <Text size={14} weight="semibold" style={[styles.grow, styles.line]}>
            {notice.quiet}
          </Text>
        </View>
      )}
      {cost?.waits === true && (
        <View style={styles.waits} testID="messages.answer.waits">
          <View style={styles.answerLine}>
            <View style={styles.markTop}>
              <DeliveryMark mark="sending" side={15} />
            </View>
            <View style={[styles.grow, styles.lines]}>
              <Text size={14} weight="semibold" style={styles.line}>
                {say.noticeWaits(cost.channel)}
              </Text>
              {notice.ask ?? (
                <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
                  {W.creditsNotInApp}
                </Text>
              )}
            </View>
          </View>
          {others.length > 0 && onTellBy != null && (
            <View style={styles.others}>
              <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
                {W.tellNowBy}
              </Text>
              <View style={styles.otherRow}>
                {others.map((other) => (
                  <Pill
                    key={other}
                    label={CHANNEL_WORD[other]}
                    kind="secondary"
                    height={tokens.sizeHit}
                    full={false}
                    accessibilityLabel={say.tellNowAs(CHANNEL_IN_LINE[other])}
                    onPress={() => onTellBy(other)}
                    testID={`messages.answer.tellBy.${other}`}
                  />
                ))}
              </View>
            </View>
          )}
        </View>
      )}
    </>
  );
}

/** Under a guest's conversation: the answer's lines, then the field and Send. */
export function AnswerBox({
  value,
  autoFocus = false,
  reason = null,
  fieldRef,
  useAnswer = null,
  starts = false,
  onChange,
  onSend,
  ...lines
}: AnswerLinesProps & {
  value: string;
  /** sc-224271: the state of Use an answer, and whether this is the conversation it opens in. */
  useAnswer?: UseAnswerState | null | undefined;
  starts?: boolean;
  autoFocus?: boolean;
  reason?: string | null | undefined;
  fieldRef?: RefObject<TextInputInstance | null>;
  onChange: (text: string) => void;
  onSend: () => void;
}) {
  const closed = reason != null;
  const [sending, setSending] = useState(starts && useAnswer === 'useAnswerSending');
  const on = !closed && !sending && value.trim() !== '';
  const [focused, setFocused] = useState(false);
  const inStream = useContext(AnswerLinesInStream);
  const room = useContext(AnswerRoom);
  const { layout } = useShell();
  const words = answerWordsIn(useLocalSearchParams<{ lang?: string }>().lang);
  const own = useRef<TextInputInstance>(null);
  const field = fieldRef ?? own;
  const button = useRef<ViewInstance>(null);
  const use = useAnswerPicker({
    state: useAnswer,
    starts,
    phone: layout === 'phone',
    words,
    text: value,
    field,
    button,
    onText: onChange,
  });
  const [tall, setTall] = useState({ box: 0, field: 0, note: 0 });
  const fieldMost =
    use.note === 'over'
      ? fieldMostWithNote({
          layout,
          lang: words.lang,
          room: room?.keysUp === true ? room.height : null,
          around: tall.box - tall.field - (room?.scrolls === true ? tall.note : 0),
        })
      : FIELD_MOST;
  const [pressed, setPressed] = useState(0);
  const sent = useEffectEvent(onSend);
  const toEnd = useEffectEvent(() => field.current?.setSelection(value.length, value.length));
  const typesAtOpen = useEffectEvent(
    () => starts && useAnswer != null && !sending && value !== '' && !opensPicker(useAnswer),
  );

  useEffect(() => {
    const later = typesAtOpen()
      ? setTimeout(() => {
          focusChecked(field);
          toEnd();
        }, SETTLED_MS)
      : undefined;

    return () => clearTimeout(later);
  }, [field]);
  useEffect(() => {
    if (pressed === 0) return undefined;
    const answered = setTimeout(() => {
      setSending(false);
      sent();
    }, ANSWER_SENDS_MS);

    return () => clearTimeout(answered);
  }, [pressed]);

  const send = () => {
    use.typed();
    if (useAnswer == null) {
      onSend();
      return;
    }
    setSending(true);
    setPressed((now) => now + 1);
  };

  return (
    <View
      style={styles.answer}
      onLayout={(event) => {
        const box = event.nativeEvent.layout.height;
        setTall((now) => (now.box === box ? now : { ...now, box }));
      }}
    >
      {closed ? <WhyNot words={reason} /> : inStream ? null : <AnswerLines {...lines} />}
      <AnswerNote
        use={use}
        onTop={(note) => setTall((now) => (now.note === note ? now : { ...now, note }))}
      />
      {use.offered && !closed && !sending && (
        <UseAnswer
          use={use}
          field={field}
          button={button}
          under={room == null ? null : room.height - tall.field - tokens.spaceXs}
        />
      )}
      <View style={styles.answerRow}>
        <TextField
          ref={field}
          value={value}
          onChangeText={(text) => {
            onChange(text);
            use.typed();
          }}
          onLayout={(event) => {
            const high = event.nativeEvent.layout.height;
            setTall((now) => (now.field === high ? now : { ...now, field: high }));
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={W.writeYourAnswer}
          multiline
          editable={!closed}
          {...(sending ? { readOnly: true } : {})}
          autoFocus={autoFocus && !closed}
          autoCorrect
          spellCheck
          autoCapitalize="sentences"
          style={[styles.answerField, { maxHeight: fieldMost }, focused && styles.answerFieldOn]}
          accessibilityLabel={closed ? `${W.writeYourAnswer}, ${reason}` : W.writeYourAnswer}
          accessibilityState={{ disabled: closed || sending, busy: sending }}
          testID="messages.answer"
        />
        <SendButton on={on} onPress={send} why={reason} testID="messages.answer.send" />
      </View>
    </View>
  );
}

/** At the list's foot and after a message: To and its chip over a field that opens the composer. */
export function MiniComposer({
  to,
  placeholder,
  off = false,
  reason,
  locked = false,
  follow,
  kept,
  toWord = W.to,
  onOpen,
}: {
  to: string;
  /** To in the words of the chip beside it, for a board in another locale (sc-179346). */
  toWord?: string | undefined;
  placeholder: string;
  off?: boolean;
  /** sc-178356: the first message's guests still on the guest list, said under a follow-up's composer; none turns it off. */
  follow?: number | undefined;
  /** Why nothing can be sent from this event, shown over the composer it turns off. */
  reason?: string | null | undefined;
  /** Write a follow-up under a sent message: To is the first message's audience and does not open. */
  locked?: boolean;
  /** sc-184409: the follow-up Soirely refused because nobody was left, kept as typed under the refusal. */
  kept?: string | undefined;
  onOpen: (picking: boolean) => void;
}) {
  const nobody = follow === 0;
  const closed = reason != null;
  const shut = off || closed || nobody;
  const refused = nobody && kept != null;

  useEffect(() => {
    if (refused) Keyboard.dismiss();
  }, [refused]);

  return (
    <View style={styles.mini}>
      {closed && <WhyNot words={reason} />}
      {refused && (
        <ReadOutAlertLine text={W.noFollowUpRecipients} testID="messages.followRefused" />
      )}
      <MiniTo toWord={toWord}>
        {locked ? (
          <ToChip text={to} toWord={toWord} />
        ) : (
          <ToChip text={to} toWord={toWord} off={off || closed} onPress={() => onOpen(true)} />
        )}
      </MiniTo>
      <View style={styles.miniRow}>
        <Pressable
          onPress={shut ? undefined : () => onOpen(false)}
          disabled={shut}
          style={({ pressed }) => [styles.miniField, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={closed ? `${placeholder}, ${reason}` : placeholder}
          accessibilityValue={refused ? { text: kept } : undefined}
          accessibilityHint={nobody ? W.noRecipientsLeft : undefined}
          accessibilityState={{ disabled: shut }}
          testID="messages.mini"
        >
          {refused ? (
            <Text size={16} accessible={false} style={styles.kept} testID="messages.mini.kept">
              {kept}
            </Text>
          ) : (
            <Text size={16} weight="medium" accessible={false} style={styles.placeholder}>
              {placeholder}
            </Text>
          )}
        </Pressable>
        <SendButton on={false} testID="messages.mini.send" />
      </View>
      {follow != null && (
        <View style={styles.miniFollow} testID="messages.mini.follow">
          <MessageGlyph name="group" size={15} ink={INK2} weight={2.1} />
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.miniFollowWords]}>
            {nobody ? W.noRecipientsLeft : say.followUpLine(follow)}
          </Text>
        </View>
      )}
    </View>
  );
}

/** Why nothing can be sent: the mark and the reason, in the secondary ink, never colour alone. */
export function WhyNot({ words }: { words: string }) {
  return (
    <View style={styles.whyNot} testID="messages.closed">
      <View style={styles.whyMark}>
        <Glyph name="info" size={16} ink={INK2} weight={2.2} />
      </View>
      <Text size={14} weight="medium" style={[styles.secondary, styles.whyWords]}>
        {words}
      </Text>
    </View>
  );
}

/** The preview's one-line bar: back to the words, Preview on, and Send; with onSave, a scheduled message being edited, Save instead, and it still goes at its time. */
export function PreviewBar({
  sendRef,
  onEdit,
  onSend,
  onSave,
}: {
  sendRef?: Ref<ViewInstance> | undefined;
  onEdit: () => void;
} & ({ onSend: () => void; onSave?: undefined } | { onSend?: undefined; onSave: () => void })) {
  return (
    <View style={styles.bar}>
      <TextAction label={W.edit} glyph="edit" onPress={onEdit} testID="messages.edit" />
      <TextAction
        label={W.previewOn}
        glyph="eye"
        onPress={onEdit}
        accessibilityLabel={`${W.previewOn}, ${W.preview}`}
        testID="messages.previewOn"
      />
      <View style={styles.grow} />
      {onSave == null ? (
        <SendButton ref={sendRef} on onPress={onSend} testID="messages.preview.send" />
      ) : (
        <Pill
          label={W.save}
          height={tokens.sizeHit}
          full={false}
          kind="primary"
          onPress={onSave}
          testID="messages.preview.save"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: INK2 },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  placeholder: { color: tokens.colorInkTertiary },
  line: { lineHeight: 13.5 * 1.4 },
  markTop: { paddingTop: 1 },
  send: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccent,
  },
  sendOff: { backgroundColor: tokens.colorInsetBorder },
  head: { gap: tokens.spaceSm },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  toWord: { minWidth: 24, flexShrink: 0, minHeight: tokens.sizeHit, justifyContent: 'center' },
  byWord: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  ticks: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  tick: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  tickOn: { paddingLeft: 11, backgroundColor: tokens.colorAccentTint },
  tickOff: {
    backgroundColor: tokens.colorCard,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
  },
  composer: {
    paddingTop: tokens.spaceLg,
    paddingHorizontal: 14,
    paddingBottom: tokens.spaceXs,
    gap: tokens.spaceSm,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  composerOn: { borderWidth: 2, borderColor: tokens.colorAccent },
  subjectRow: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  bodyError: { paddingBottom: tokens.spaceXs },
  whyNot: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  quiet: { paddingLeft: 23 },
  whyMark: { paddingTop: 2 },
  whyWords: { flex: 1, lineHeight: 14 * 1.4 },
  nobody: {
    flexShrink: 1,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
  },
  bare: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: 0,
    paddingVertical: tokens.spaceXxs,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  subject: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 24, maxHeight: 220, textAlignVertical: 'top' },
  tokenRun: { color: tokens.colorAccentText, backgroundColor: tokens.colorAccentTint },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  previewOff: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  previewOffWords: { lineHeight: 13.5 * 1.45 },
  bracesWords: { lineHeight: tokens.typeSmall.size * tokens.typeSmall.lineHeight },
  // A phone has no room for Insert, Preview, Change when and Save in one row, so Save goes under them whole.
  toolsWrap: { flexWrap: 'wrap', rowGap: 0 },
  saveAt: { flexShrink: 0, marginLeft: 'auto' },
  goes: { textAlign: 'right' },
  answer: { gap: tokens.spaceXs },
  answerLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  lines: { gap: tokens.spaceHair },
  waits: {
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  others: { gap: tokens.spaceXs },
  otherRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  answerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.spaceMd },
  answerField: {
    flex: 1,
    minHeight: tokens.sizeHit,
    paddingHorizontal: 14,
    paddingVertical: tokens.spaceMd,
    borderRadius: 22,
    borderWidth: 1.5,
    fontSize: 16,
  },
  answerFieldOn: { borderWidth: 2, borderColor: tokens.colorAccent },
  mini: {
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
    paddingLeft: 14,
    paddingRight: tokens.spaceMd,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  miniRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  miniField: { flex: 1, minHeight: tokens.sizeHit, justifyContent: 'center' },
  kept: { paddingVertical: 11, lineHeight: 16 * 1.4 },
  miniFollow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  miniFollowWords: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXl,
    paddingVertical: tokens.spaceXs,
    paddingLeft: 14,
    paddingRight: tokens.spaceXs,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
});
