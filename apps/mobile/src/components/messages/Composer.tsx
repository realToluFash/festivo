import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { INSERTABLE_TOKENS, MESSAGE_MAXIMUM, SUBJECT_MAXIMUM } from '@soirely/domain';
import {
  type Ref,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { useLayout } from '../../layout/useLayout.ts';
import type { Written } from '../../kit/guestMessages.ts';
import {
  type TokenNames,
  fieldOfWire,
  fieldHint,
  fieldWire,
  holdsBraces,
  keepWhole,
  outsideToken,
  tokenSpans,
} from '../../kit/messageField.ts';
import { tokens } from '../../theme/tokens.ts';
import { ReadOutAlertLine } from '../AlertLine.tsx';
import { FieldError, TextField, type TextFieldProps } from '../Field.tsx';
import { putKeysAway, raiseKeysOn } from '../keyboardWatch.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';
import { MiniTo, ToChip } from './ComposerAudience.tsx';
import { keptFollowUp } from './keptFollowUp.ts';
import { LetThemKnowBy, ReachLines } from './LetThemKnowBy.tsx';

const INK2 = tokens.colorInkSecondary;

export const LandscapeComposer = createContext<{
  beside: boolean;
  onFieldFocus: () => void;
  onComposerLayout: (height: number, underMessage: number | null) => void;
} | null>(null);

export function ComposerSend({
  written,
  busy,
  sendRef,
  onSend,
}: {
  written: Written;
  busy: boolean;
  sendRef: RefObject<ViewInstance | null>;
  onSend: () => void;
}) {
  return (
    <SendButton
      ref={sendRef}
      on={!busy && written.message.trim() !== ''}
      onPress={onSend}
      testID="messages.send"
    />
  );
}

export function SendButton({
  on,
  onPress,
  why = null,
  ref,
  testID,
}: {
  on: boolean;
  onPress?: (() => void) | undefined;
  why?: string | null;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      ref={ref}
      onPress={on ? onPress : undefined}
      disabled={!on}
      style={({ pressed }) => [styles.send, !on && styles.sendOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={
        why == null ? t('eventMessages.send') : `${t('eventMessages.send')}, ${why}`
      }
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

/** The To line, then Let them know by and what the ticks reach (sc-126757). Its picker is drawn by the page: on a phone the keys moving To in or out of the conversation remount this, and a sheet remounted as it opens leaves an invisible window over the screen (sc-32077). */
export function ToHead({
  chip,
  nobody,
  refused = null,
  picking,
  chipRef,
  onPicking,
  channels,
  onChannels,
  reach,
  showingCheck = false,
  onLineFoot,
  channelsOff = false,
  locked = null,
}: {
  /** The chip's words: what To reaches, with its count once counted. */
  chip: string;
  /** Nobody matches To as last counted. */
  nobody: boolean;
  /** Choose at least one guest, said beside To (sc-31556). */
  refused?: string | null;
  picking: boolean;
  chipRef: RefObject<ViewInstance | null>;
  onPicking: (picking: boolean) => void;
  channels: readonly GuestMessageChannel[];
  channelsOff?: boolean;
  onChannels: (next: GuestMessageChannel[]) => void;
  reach: GuestMessageCheck | null;
  showingCheck?: boolean;
  /** Where the line refusing To ends, from the row's top. */
  onLineFoot?: (foot: number) => void;
  /** A follow-up's chip, which does not open: it goes to whom the first message went. */
  locked?: string | null;
}) {
  const { t } = useTranslation();
  const phone = useLayout().kind === 'phone';
  const lineFoot = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    onLineFoot?.(y + height);
  };

  if (locked != null)
    return (
      <View style={styles.headRow}>
        <View style={styles.toWord}>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {t('eventMessages.to')}
          </Text>
        </View>
        <ToChip ref={chipRef} text={locked} toWord={t('eventMessages.to')} />
      </View>
    );

  return (
    <View style={styles.head}>
      <View style={styles.headRow}>
        <View style={styles.toWord}>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {t('eventMessages.to')}
          </Text>
        </View>
        <ToChip
          ref={chipRef}
          text={chip}
          toWord={t('eventMessages.to')}
          open={picking}
          off={channelsOff}
          onPress={() => {
            if (phone) putKeysAway();
            onPicking(true);
          }}
        />
        {nobody && (
          <View style={styles.nobody} testID="messages.nobody" onLayout={lineFoot}>
            <Glyph name="info" size={15} ink={INK2} weight={2.2} />
            <Text size={14} weight="semibold" style={[styles.secondary, styles.shrink]}>
              {t('eventMessages.nobodyMatches')}
            </Text>
          </View>
        )}
      </View>
      {refused != null && (
        <View onLayout={lineFoot}>
          <ReadOutAlertLine text={refused} testID="messages.toRefused" />
        </View>
      )}
      <LetThemKnowBy channels={channels} onChange={onChannels} off={channelsOff} />
      {reach != null && !nobody && (
        <ReachLines check={reach} channels={channels} names={showingCheck ? 'none' : 'all'} />
      )}
    </View>
  );
}

export type FieldWords = Partial<Record<'subject' | 'message', string>>;

/** The composer: the Subject over a hairline, the words, then Send. Neither field stops the typing or cuts a paste. */
export function NewComposer({
  written,
  refused,
  refusalAttempt,
  tight,
  busy,
  tools,
  autoFocus,
  subjectRef,
  bodyRef,
  focusMessageRef,
  sendRef,
  insertRef,
  previewOff,
  onWrite,
  onCaret,
  onInsert,
  onPreview,
  onSend,
  onConfirm,
  editing,
  held = false,
  shrinks = false,
  messageKeysUp = false,
}: {
  written: Written;
  refused: FieldWords;
  refusalAttempt?: unknown;
  tight: boolean;
  /** The box gives up height, down to a line, before the composer runs past what holds it (sc-172033). */
  shrinks?: boolean;
  busy: boolean;
  /** Read in full ink, nothing typed taken, while Soirely answers the check's Send (sc-134695). */
  held?: boolean;
  /** Without Send while the check is up, which has its own. */
  tools: boolean;
  autoFocus: boolean;
  messageKeysUp?: boolean;
  subjectRef: RefObject<TextInputInstance | null>;
  bodyRef: RefObject<TextInputInstance | null>;
  focusMessageRef?: Ref<() => void>;
  sendRef: RefObject<ViewInstance | null>;
  insertRef: RefObject<ViewInstance | null>;
  /** Preview is off: `quiet` while To matches nobody, whose row already says so; otherwise the line said beside it. */
  previewOff: { quiet: true } | { line: string } | null;
  onWrite: (next: Partial<Written>) => void;
  onCaret: (at: number) => void;
  onInsert: () => void;
  onPreview: () => void;
  onSend: () => void;
  onConfirm?: (() => void) | undefined;
  /** A Scheduled message open in the box: Change when and Save in place of Send (sc-3963). */
  editing?: { onChangeWhen: () => void; onSave: () => void } | undefined;
}) {
  const { t } = useTranslation();
  const names = useTokenNames();
  const braces = holdsBraces(fieldOfWire(written.message, names), names);
  const [focused, setFocused] = useState<'subject' | 'message' | 'messageWithKeys' | null>(null);
  const [hadMessageKeys, setHadMessageKeys] = useState(messageKeysUp);
  const requestedMessageFocus = useRef(false);
  const [room, setRoom] = useState<number | null>(null);
  const [needs, setNeeds] = useState<number | null>(null);
  const landscape = useContext(LandscapeComposer);
  const fieldLayout = useRef({ height: 0, messageBottom: 0 });
  const reportComposerLayout = useCallback(() => {
    const { height, messageBottom } = fieldLayout.current;
    if (height > 0) {
      const underMessage =
        height >= messageBottom && messageBottom > 0 ? height - messageBottom : null;
      landscape?.onComposerLayout(height, underMessage);
    }
  }, [landscape]);
  useLayoutEffect(reportComposerLayout, [reportComposerLayout]);
  // Beside Send only on one line; otherwise under the row whole, so no word breaks (sc-32077).
  const pageLineBeside = room == null || needs == null || needs <= room;
  const on = written.message.trim() !== '';
  const recoverMessageFocus =
    Platform.OS === 'android' && messageKeysUp && !held && focused !== 'message';

  if (hadMessageKeys !== messageKeysUp) {
    setHadMessageKeys(messageKeysUp);
    if (!messageKeysUp && focused === 'messageWithKeys') setFocused(null);
  }

  const recoverMessage = useCallback(
    (body: TextInputInstance, needsNativeFocus = true) => {
      if (!recoverMessageFocus) return;
      setFocused('messageWithKeys');
      if (requestedMessageFocus.current) return;
      requestedMessageFocus.current = true;
      if (needsNativeFocus) raiseKeysOn(body);
    },
    [recoverMessageFocus],
  );

  const focusMessage = () => {
    const body = bodyRef.current;
    if (body == null) return;
    if (!recoverMessageFocus) {
      body.focus();
      return;
    }
    const alreadyFocused = body.isFocused();
    if (!alreadyFocused) body.focus();
    if (body.isFocused()) recoverMessage(body, alreadyFocused);
  };
  useImperativeHandle(focusMessageRef, () => focusMessage);

  useEffect(() => {
    if (!messageKeysUp) requestedMessageFocus.current = false;
    const body = bodyRef.current;
    // Gboard can open on Message without delivering a focus event (QA #176967).
    if (body?.isFocused()) recoverMessage(body);
  }, [bodyRef, messageKeysUp, recoverMessage]);

  return (
    <View
      style={[styles.composer, focused != null && styles.composerOn, shrinks && styles.shrink]}
      onLayout={(event) => {
        fieldLayout.current.height = event.nativeEvent.layout.height;
        reportComposerLayout();
      }}
    >
      <View style={styles.subjectRow}>
        <TextField
          ref={subjectRef}
          onFocus={() => {
            setFocused('subject');
            landscape?.onFieldFocus();
          }}
          onBlur={() => setFocused((field) => (field === 'subject' ? null : field))}
          submitting={held}
          wrong={refused.subject != null}
          value={written.subject}
          onChangeText={(subject) => onWrite({ subject })}
          placeholder={t('eventMessages.subject')}
          autoCapitalize="sentences"
          returnKeyType={onConfirm == null ? 'next' : 'go'}
          submitBehavior={onConfirm == null ? undefined : 'submit'}
          onSubmitEditing={onConfirm ?? focusMessage}
          style={[styles.bare, styles.subject]}
          accessibilityLabel={t('eventMessages.subject')}
          testID="messages.subject"
        />
        {refused.subject != null && (
          <View style={styles.under}>
            <FieldError message={refused.subject} attempt={refusalAttempt} />
          </View>
        )}
      </View>
      <TokenField
        fieldRef={bodyRef}
        onFocus={() => {
          requestedMessageFocus.current = false;
          setFocused('message');
          landscape?.onFieldFocus();
        }}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          fieldLayout.current.messageBottom = y + height;
          reportComposerLayout();
        }}
        onBlur={() => setFocused((field) => (field === 'subject' ? field : null))}
        submitting={held}
        wrong={refused.message != null}
        wire={written.message}
        braces={braces}
        onWire={(message) => {
          const body = bodyRef.current;
          if (body != null) recoverMessage(body);
          onWrite({ message });
        }}
        onCaret={onCaret}
        placeholder={t('eventMessages.writeToGuests')}
        multiline
        returnKeyType={onConfirm == null ? undefined : 'go'}
        submitBehavior={onConfirm == null ? undefined : 'submit'}
        onSubmitEditing={onConfirm}
        autoFocus={autoFocus}
        autoCapitalize="sentences"
        style={[styles.bare, styles.body, tight && styles.bodyTight, shrinks && styles.shrink]}
        label={t('eventMessages.message')}
        testID="messages.body"
      />
      {refused.message != null && (
        <View style={styles.under}>
          <FieldError message={refused.message} attempt={refusalAttempt} />
        </View>
      )}
      {braces && (
        <View style={styles.under}>
          <Text
            size={tokens.typeSmall.size}
            style={[styles.secondary, styles.bracesWords]}
            accessible={false}
            importantForAccessibility="no"
            testID="messages.braces"
          >
            {t('eventMessages.typedBraces')}
          </Text>
        </View>
      )}
      {tools && (
        <View style={[styles.tools, editing != null && styles.toolsWrap]}>
          <TextAction
            ref={insertRef}
            label={t('eventMessages.insert')}
            renderMark={(ink) => <MessageGlyph name="braces" size={17} ink={ink} weight={2.1} />}
            onPress={onInsert}
            testID="messages.insert"
          />
          <TextAction
            label={t('eventMessages.preview')}
            glyph="eye"
            onPress={onPreview}
            off={!on || previewOff != null}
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
                    {t('eventMessages.goesOnTheirPage')}
                  </Text>
                )}
              </View>
              {landscape?.beside !== true && (
                <ComposerSend written={written} busy={busy} sendRef={sendRef} onSend={onSend} />
              )}
            </>
          ) : (
            <>
              <TextAction
                label={t('eventMessages.changeWhen')}
                glyph="clock"
                onPress={editing.onChangeWhen}
                testID="messages.changeWhen"
              />
              <View style={styles.saveAt}>
                <Pill
                  label={t('eventMessages.save')}
                  height={tokens.sizeHit}
                  full={false}
                  kind={!busy && on ? 'primary' : 'off'}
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
          {t('eventMessages.goesOnTheirPage')}
        </Text>
      )}
      {tools && editing == null && (
        <MeasuredWords
          words={[t('eventMessages.goesOnTheirPage')]}
          size={13}
          weight="medium"
          onWidth={(_, width) => setNeeds(width)}
        />
      )}
      {tools && previewOff != null && 'line' in previewOff && (
        <View style={styles.previewOff} testID="messages.previewOff">
          <Glyph name="info" size={15} ink={INK2} weight={2.2} />
          <Text
            size={13.5}
            weight="medium"
            style={[styles.secondary, styles.grow, styles.offWords]}
          >
            {previewOff.line}
          </Text>
        </View>
      )}
    </View>
  );
}

/** Each token's word as the Message field shows it. */
export function useTokenNames(): TokenNames {
  const { t } = useTranslation();

  return Object.fromEntries(
    INSERTABLE_TOKENS.map((token) => [token, t(`eventMessages.token.${token}`)]),
  ) as Record<keyof TokenNames, string>;
}

/** The Message: typed text and the tokens only Insert makes, each one run taken whole, the caret kept at its edges. */
function TokenField({
  label,
  wire,
  braces,
  fieldRef,
  onWire,
  onCaret,
  ...rest
}: Omit<TextFieldProps, 'value' | 'onChangeText' | 'children' | 'accessibilityLabel'> & {
  label: string;
  wire: string;
  /** Typed braces stand, so the field says the braces line after its tokens' lines. */
  braces: boolean;
  fieldRef: RefObject<TextInputInstance | null>;
  onWire: (wire: string) => void;
  onCaret: (at: number) => void;
}) {
  const { t } = useTranslation();
  const names = useTokenNames();
  const text = fieldOfWire(wire, names);
  const caretTo = useRef<number | null>(null);
  const latest = useRef(text);
  const backspace = useRef(false);
  const hint = fieldHint(
    text,
    names,
    (token) => t('eventMessages.tokenHint', { token }),
    braces ? t('eventMessages.typedBraces') : null,
  );
  const pieces: { text: string; token: boolean }[] = [];
  let from = 0;

  for (const span of tokenSpans(text, names)) {
    if (span.from > from) pieces.push({ text: text.slice(from, span.from), token: false });
    pieces.push({ text: text.slice(span.from, span.to), token: true });
    from = span.to;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), token: false });

  useLayoutEffect(() => {
    latest.current = text;
  }, [text]);

  useEffect(() => {
    const at = caretTo.current;
    if (at == null) return;
    caretTo.current = null;
    fieldRef.current?.setSelection(at, at);
  }, [text, fieldRef]);

  return (
    <TextField
      {...rest}
      ref={fieldRef}
      accessibilityLabel={label}
      accessibilityHint={hint === '' ? undefined : hint}
      onKeyPress={(event) => {
        backspace.current = event.nativeEvent.key === 'Backspace';
      }}
      onChangeText={(next) => {
        const kept = keepWhole(latest.current, next, names, backspace.current);
        backspace.current = false;
        latest.current = kept.text;
        if (kept.text !== next) caretTo.current = kept.caret;
        onWire(fieldWire(kept.text, names));
      }}
      onSelectionChange={(event) => {
        const { start, end } = event.nativeEvent.selection;
        const at = outsideToken(latest.current, start, names);
        const to = outsideToken(latest.current, end, names);
        if (at !== start || to !== end) fieldRef.current?.setSelection(at, to);
        onCaret(to);
      }}
    >
      {pieces.map((piece, at) =>
        piece.token ? (
          <Text key={at} size={16} weight="semibold" style={styles.tokenRun}>
            {piece.text}
          </Text>
        ) : (
          piece.text
        ),
      )}
    </TextField>
  );
}

export function useLimitWords(): Record<'subject' | 'message', string> {
  const { t } = useTranslation();

  return {
    subject: t('eventMessages.subjectTooLong', { count: SUBJECT_MAXIMUM }),
    message: t('eventMessages.messageTooLong', { count: MESSAGE_MAXIMUM }),
  };
}

export function MiniComposer({
  to,
  reason,
  off: held = false,
  placeholder: words,
  locked = false,
  followRecipients,
  kept,
  refusal,
  onOpen,
}: {
  to: string;
  off?: boolean;
  reason: string | null;
  /** Write a follow-up under a sent message; Write to your guests otherwise. */
  placeholder?: string | undefined;
  locked?: boolean;
  followRecipients?: number | undefined;
  /** A returned follow-up's words, shown in the off field once nobody is left to send them to (ux, #180221). */
  kept?: string | undefined;
  refusal?: string | undefined;
  onOpen: (picking: boolean) => void;
}) {
  const { t } = useTranslation();
  const shown = keptFollowUp(followRecipients, kept);
  const unavailable = followRecipients === 0 ? t('eventMessages.noRecipientsLeft') : undefined;
  const off = held || reason != null || unavailable != null;
  const placeholder = words ?? t('eventMessages.writeToGuests');
  const toWord = t('eventMessages.to');

  return (
    <View style={styles.mini}>
      {reason != null && <WhyNot words={reason} />}
      {refusal != null && <ReadOutAlertLine text={refusal} testID="messages.followRefused" />}
      <MiniTo toWord={toWord}>
        {locked ? (
          <ToChip text={to} toWord={toWord} />
        ) : (
          <ToChip text={to} toWord={toWord} off={off} onPress={() => onOpen(true)} />
        )}
      </MiniTo>
      <View style={styles.miniRow}>
        <Pressable
          onPress={off ? undefined : () => onOpen(false)}
          disabled={off}
          style={({ pressed }) => [styles.miniField, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={reason == null ? placeholder : `${placeholder}, ${reason}`}
          accessibilityHint={unavailable}
          accessibilityValue={shown == null ? undefined : { text: shown }}
          accessibilityState={{ disabled: off }}
          testID="messages.mini"
        >
          {refusal != null && shown != null ? (
            <Text size={16} accessible={false} style={styles.kept} testID="messages.mini.kept">
              {shown}
            </Text>
          ) : (
            <Text
              size={16}
              weight="medium"
              accessible={false}
              numberOfLines={shown == null ? undefined : 1}
              style={styles.placeholder}
            >
              {shown ?? placeholder}
            </Text>
          )}
        </Pressable>
        <SendButton on={false} why={reason} testID="messages.mini.send" />
      </View>
      {followRecipients != null && (
        <View style={styles.miniFollow} testID="messages.mini.follow">
          <MessageGlyph name="group" size={15} ink={INK2} weight={2.1} />
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.grow]}>
            {unavailable ?? t('eventMessages.followLine', { count: followRecipients })}
          </Text>
        </View>
      )}
    </View>
  );
}

export function WhyNot({ words, ref }: { words: string; ref?: Ref<TextHandle> | undefined }) {
  return (
    <View style={styles.whyNot} testID="messages.closed">
      <View style={styles.whyMark}>
        <Glyph name="info" size={16} ink={INK2} weight={2.2} />
      </View>
      <Text ref={ref} size={14} weight="medium" style={[styles.secondary, styles.whyWords]}>
        {words}
      </Text>
    </View>
  );
}

/** Where a composer would be, for a member who only reads (sc-3957's line). */
export function OnlySendCard() {
  const { t } = useTranslation();

  return (
    <View style={styles.card} testID="messages.noManage">
      <View style={styles.whyMark}>
        <Glyph name="info" size={16} ink={INK2} weight={2.2} />
      </View>
      <Text size={14} weight="medium" style={[styles.secondary, styles.whyWords]}>
        {t('eventMessages.onlySend')}
      </Text>
    </View>
  );
}

export function RefusedLine({
  words,
  onSeen,
}: {
  words: string;
  onSeen?: (() => void) | undefined;
}) {
  const ref = useRef<TextHandle>(null);

  useEffect(() => {
    const later = setTimeout(() => {
      moveScreenReaderFocus(ref.current);
      onSeen?.();
    }, 350);

    return () => clearTimeout(later);
  }, [words, onSeen]);

  return <WhyNot ref={ref} words={words} />;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  secondary: { color: INK2 },
  accent: { color: tokens.colorAccentText, fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  placeholder: { color: tokens.colorInkTertiary },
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
  nobody: {
    flexShrink: 1,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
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
  under: { paddingBottom: tokens.spaceXs },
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
  bodyTight: { maxHeight: 76 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  toolsWrap: { flexWrap: 'wrap', rowGap: 0 },
  saveAt: { flexShrink: 0, marginLeft: 'auto' },
  tokenRun: { color: tokens.colorAccentText, backgroundColor: tokens.colorAccentTint },
  previewOff: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  offWords: { lineHeight: 13.5 * 1.45 },
  bracesWords: { lineHeight: tokens.typeSmall.size * tokens.typeSmall.lineHeight },
  goes: { textAlign: 'right' },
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
  whyNot: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  whyMark: { paddingTop: 2 },
  whyWords: { flex: 1, lineHeight: 14 * 1.4 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
});
