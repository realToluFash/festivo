import { type Ref, type RefObject, useEffect, useRef, useState } from 'react';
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
import { putKeysAway, useKeysUp } from '../../components/keyboardWatch.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { FieldHint } from '../FieldHint.tsx';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { CaretBox } from './CaretBox.tsx';
import { MessageField } from './WriteField.tsx';
import { Card, ErrorLine } from './WriteParts.tsx';
import { MessagePreview } from './WritePreview.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { BackPill } from './WriteStream.tsx';
import { SendButton } from './WriteTalk.tsx';
import { type Act, type Flow, type Message, hasWords, maySend, writtenTo } from './writeFlow.ts';
import { chipWord } from './writeLines.ts';
import { story } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;

/** What the page’s Insert and check need of the follow-up’s own box. */
export interface FollowBox {
  bodyRef: RefObject<TextInputInstance | null>;
  caretRef: RefObject<{ at: number; next: number | null }>;
  insertRef: RefObject<ViewInstance | null>;
  sendRef: RefObject<ViewInstance | null>;
  /** It has the caret as it opens with the page. */
  typing: boolean;
}

export function FollowTo({ root, flow }: { root: Message; flow: Flow }) {
  const { t, locale } = useSpeech();
  const stacked = useStacked();
  const count = new Intl.NumberFormat(locale).format(writtenTo(flow, root.written).length);
  const words = `${chipWord(t, root.written.to, flow.saved)} · ${count}`;

  return (
    <View
      style={[styles.to, stacked && styles.toStacked]}
      accessible
      accessibilityLabel={`${t('eventMessages.to')}: ${words.replace(' · ', ', ')}`}
    >
      <Words size={15} line={1.3} ink={INK2}>
        {t('eventMessages.to')}
      </Words>
      <View style={styles.chip}>
        <PillWords size={15} line={1.25} weight="semibold" ink={tokens.colorAccent}>
          {words}
        </PillWords>
      </View>
    </View>
  );
}

/** At the foot of a message that has gone: another to the same guests. */
export function FollowUp({
  root,
  flow,
  act,
  off,
  box,
}: {
  root: Message;
  flow: Flow;
  act: (one: Act) => void;
  /** The newest can still be cancelled. */
  off: boolean;
  box: FollowBox;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const open = flow.under === root.id;
  const mark = useMarkSize(15);
  const [pressed, setPressed] = useState(box.typing);
  const kept = flow.follows[root.id];
  const help = (
    <View style={styles.help}>
      {!stacked && (
        <AtFirstLine on words={13} line={1.45} mark={mark}>
          <MessageGlyph name="group" size={mark} ink={INK2} weight={2} />
        </AtFirstLine>
      )}
      <Words size={13} line={1.45} ink={INK2} figures accessible style={styles.grow}>
        {t('eventMessages.followLine', { count: root.people })}
      </Words>
    </View>
  );
  if (open)
    return (
      <View style={styles.opened}>
        <Editor flow={flow} act={act} box={box} focused={pressed} />
        {help}
      </View>
    );

  return (
    <Card style={styles.card}>
      <FollowTo root={root} flow={flow} />
      <View style={[styles.row, stacked && styles.rowStacked]}>
        <Pressable
          onPress={() => {
            setPressed(true);
            act({ do: 'follow', id: root.id });
          }}
          disabled={off}
          style={[styles.way, stacked ? styles.wayStacked : styles.grow, off && styles.wayOff]}
          accessibilityRole="button"
          accessibilityLabel={t('eventMessages.writeFollowUp')}
          accessibilityState={{ disabled: off }}
          testID="demo.write.follow"
        >
          <Words size={16} line={1.4} ink={INK2} numberOfLines={stacked ? undefined : 1}>
            {kept == null || kept.wire === '' ? t('eventMessages.writeFollowUp') : kept.wire}
          </Words>
        </Pressable>
        <SendButton
          label={t('eventMessages.send')}
          off
          onPress={() => undefined}
          testID="demo.write.follow.off"
        />
      </View>
      {help}
    </Card>
  );
}

/** The follow-up as a guest will have it, over the message it follows. */
export function FollowPreview({
  flow,
  act,
  asRef,
  titleRef,
}: {
  flow: Flow;
  act: (one: Act) => void;
  asRef: RefObject<ViewInstance | null>;
  titleRef: Ref<TextHandle>;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { top } = useSafeAreaInsets();

  return (
    <View style={styles.grow} testID="demo.write.follow.previewed">
      <View
        style={[
          styles.previewBar,
          { paddingTop: (phone ? top : 0) + 6, paddingHorizontal: phone ? 20 : 24 },
          stacked && styles.previewStacked,
        ]}
      >
        <BackPill
          name={t('eventMessages.edit')}
          said={t('eventMessages.edit')}
          onPress={() => act({ do: 'preview', on: false })}
          testID="demo.write.follow.edit"
        />
        <Words
          ref={titleRef}
          size={17}
          line={1.25}
          weight="bold"
          accessible
          accessibilityRole="header"
          style={!stacked && styles.grow}
        >
          {t('eventMessages.preview')}
        </Words>
      </View>
      <MessagePreview flow={flow} act={act} asRef={asRef} />
    </View>
  );
}

function Editor({
  flow,
  act,
  box: { bodyRef, caretRef, insertRef, sendRef },
  focused,
}: {
  flow: Flow;
  act: (one: Act) => void;
  box: FollowBox;
  focused: boolean;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const size = 16 * useTextScale();
  const title = useRef<TextInputInstance>(null);
  const [caretAt, setCaretAt] = useState<number | null>(null);
  const { written, problem } = flow;
  const ready = maySend(written);
  useEffect(() => {
    if (!focused) return undefined;
    const wait = setTimeout(() => bodyRef.current?.focus(), 250);

    return () => clearTimeout(wait);
  }, [focused, bodyRef]);
  useShutsBlank(flow, act);

  return (
    <View style={styles.box} testID="demo.write.follow.box">
      <Pressable
        onPress={() => title.current?.focus()}
        accessible={false}
        focusable={false}
        style={[styles.title, stacked && styles.titleStacked]}
      >
        <Words size={15} line={1.3} ink={INK2}>
          {story(t, 'title')}
        </Words>
        <View style={stacked ? styles.stretch : styles.grow}>
          {written.title === '' && (
            <FieldHint size={size} ink={tokens.colorInkSecondary} words={t('eventForm.optional')} />
          )}
          <TextField
            ref={title}
            value={written.title}
            onChangeText={(words) => act({ do: 'write', part: { title: words } })}
            autoCapitalize="sentences"
            allowFontScaling={false}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => bodyRef.current?.focus()}
            accessibilityLabel={`${story(t, 'title')}, ${t('eventForm.optional')}`}
            style={[styles.titleField, { fontSize: size }]}
            testID="demo.write.follow.title"
          />
        </View>
      </Pressable>
      <View style={styles.rule} />
      <View style={styles.words}>
        <CaretBox t={t} wire={written.wire} at={caretAt} size={size} wrong={problem === 'message'}>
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
            <ErrorLine words={t('eventMessages.messageTooLong')} testID="demo.write.follow.error" />
          )}
        </CaretBox>
      </View>
      <View style={styles.tools}>
        <Tool
          ref={insertRef}
          glyph="braces"
          words={t('eventMessages.insert')}
          onPress={() => act({ do: 'sheet', sheet: 'insert' })}
          testID="demo.write.follow.insert"
        />
        <Tool
          glyph="eye"
          words={t('eventMessages.preview')}
          off={!ready}
          onPress={() => {
            putKeysAway();
            act({ do: 'preview', on: true });
          }}
          testID="demo.write.follow.preview"
        />
        <View ref={sendRef} collapsable={false} style={styles.toEnd}>
          <SendButton
            label={t('eventMessages.send')}
            off={!ready}
            onPress={() => {
              putKeysAway();
              act({ do: 'send' });
            }}
            testID="demo.write.follow.send"
          />
        </View>
      </View>
    </View>
  );
}

/** The box shuts with the keyboard while nothing is written in it. */
function useShutsBlank({ written, sheet, previewing }: Flow, act: (one: Act) => void): void {
  const keys = useKeysUp();
  const was = useRef(keys);
  const blank = !hasWords(written) && sheet == null && !previewing;

  useEffect(() => {
    const before = was.current;
    was.current = keys;
    if (before && !keys && blank) act({ do: 'unfollow' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
}

function Tool({
  glyph,
  words,
  off = false,
  onPress,
  ref,
  testID,
}: {
  glyph: 'braces' | 'eye';
  words: string;
  off?: boolean;
  onPress: () => void;
  ref?: RefObject<ViewInstance | null>;
  testID: string;
}) {
  const mark = useMarkSize(18);
  const ink = off ? tokens.colorInkTertiary : tokens.colorAccent;

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      {glyph === 'eye' ? (
        <KitMark name="eye" size={mark} ink={ink} weight={2.1} />
      ) : (
        <MessageGlyph name="braces" size={mark} ink={ink} weight={2.2} />
      )}
      <PillWords size={15} line={1.25} weight="semibold" ink={ink}>
        {words}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  stretch: { alignSelf: 'stretch' },
  pressed: { opacity: tokens.opacityPressed },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  previewStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  card: { gap: 8, paddingTop: 10, paddingBottom: 12, paddingHorizontal: 12 },
  opened: { gap: 8 },
  to: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  chip: {
    minHeight: 32,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: tokens.colorAccentTint,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowStacked: { flexDirection: 'column', alignItems: 'flex-end' },
  way: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  wayStacked: { alignSelf: 'stretch' },
  wayOff: { borderColor: tokens.colorBorder, backgroundColor: LOOK.page },
  help: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  box: {
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
  title: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  titleStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 2, paddingVertical: 8 },
  titleField: {
    minHeight: 40,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  rule: { height: 1, backgroundColor: '#E4E4EC' },
  words: { paddingTop: 6, paddingHorizontal: 14 },
  tools: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 16,
    paddingLeft: 14,
    paddingRight: 8,
    paddingBottom: 8,
  },
  tool: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  toEnd: { marginLeft: 'auto' },
});
