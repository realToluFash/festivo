import type { RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import type { RowAction } from '../../kit/whoReached.ts';
import { ACTION_WORD, isFix } from '../../kit/whoReached.ts';
import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import {
  AtFirstLine,
  Mark,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Act } from './automaticFlow.ts';
import { type Hold, INK2, marksOver } from './AutomaticParts.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import type { WhoGuest, WhoLine } from './automaticWho.ts';
import type { Pressed, Who } from './automaticWhoFlow.ts';
import { WhoMark } from './AutomaticWhoMark.tsx';
import { story } from './automaticWords.ts';

const LINE = 14;
/** How faint a button is while what it was pressed for is on its way. */
export const ON_ITS_WAY = 0.55;

const GLYPH: Readonly<Record<RowAction, KitGlyph>> = {
  fixEmail: 'mail',
  addEmail: 'mail',
  addPhone: 'device',
  trySms: 'request',
  markTold: 'tick',
  undoTold: 'undo',
};

/** One guest of Who it reached: what became of the message, what was put right since, and what can be done. */
export function Guest({
  guest,
  who,
  act,
  hold,
  nameRef,
  onElse,
}: {
  guest: WhoGuest;
  who: Who;
  act: (one: Act) => void;
  hold: Hold;
  nameRef?: RefObject<ViewInstance | null> | undefined;
  onElse: (what: string) => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const stacked = useStacked();
  const { id, name, lines, updated, told, actions } = guest;
  const over = marksOver(useTextScale());
  const waits = who.waits?.guest === id;
  const press = (pressed: Pressed) => act({ do: 'who', act: { do: 'press', pressed, guest: id } });
  const offered = who.offers === id;

  return (
    <View
      style={[styles.guest, stacked && styles.guestStacked]}
      testID={`demo.automatic.who.guest.${id}`}
    >
      <Avatar name={name} size={40} letters={14} />
      <View style={[styles.column, stacked ? styles.columnStacked : styles.grow]}>
        <Words
          ref={(view) => {
            hold(`guest.${id}`)(view);
            if (nameRef != null) nameRef.current = view;
          }}
          size={17}
          line={stacked ? 1.2 : 1.3}
          weight="semibold"
          accessible
          accessibilityRole="header"
        >
          {name}
        </Words>
        {updated.length > 0 && (
          <Words
            size={12}
            line={1.4}
            weight="semibold"
            tracking={0.02}
            ink={INK2}
            accessible
            style={styles.caption}
          >
            {story(t, 'whenSent')}
          </Words>
        )}
        {lines.map((line) => (
          <Line key={`${line.word}${line.more ?? ''}`} line={line} />
        ))}
        {told != null && <Line line={told} />}
        {updated.map((words) => (
          <Updated key={words} head={t('eventMessages.who.updatedNotSent')} words={words} />
        ))}
        {offered ? (
          <View style={styles.offer}>
            <WideButton
              label={t('eventMessages.who.sendAgain', { name })}
              kind="main"
              glyph="plane"
              hugs
              starts
              over={over}
              dim={waits ? ON_ITS_WAY : undefined}
              onPress={() => press('send')}
              testID="demo.automatic.who.send"
            />
            <View style={styles.end}>
              <TextAction
                label={t('eventMessages.who.notNow')}
                spoken={`${t('eventMessages.who.notNow')}, ${name}`}
                off={waits}
                ends
                onPress={() => act({ do: 'who', act: { do: 'notNow' } })}
                testID="demo.automatic.who.notNow"
              />
            </View>
            {who.refused === id && <Refused words={t('eventMessages.who.textNotSent', { name })} />}
          </View>
        ) : (
          actions.length > 0 && (
            <View style={updated.length > 0 ? styles.offer : styles.actions}>
              {actions.map((action) => {
                const label = t(ACTION_WORD[action]);
                const shared = {
                  label,
                  spoken: `${label}, ${name}`,
                  testID: `demo.automatic.who.${action}.${id}`,
                };
                if (isFix(action))
                  return (
                    <WideButton
                      key={action}
                      {...shared}
                      kind="tint"
                      glyph={GLYPH[action]}
                      hugs
                      starts
                      over={over}
                      onPress={() => onElse(label)}
                    />
                  );

                return (
                  // Where Not now stood stays empty: a second tap there would mark the guest.
                  <View key={action} style={updated.length > 0 && !stacked && styles.clear}>
                    <TextAction
                      {...shared}
                      glyph={GLYPH[action]}
                      off={waits}
                      onPress={() => press(action === 'undoTold' ? 'untell' : 'tell')}
                    />
                  </View>
                );
              })}
            </View>
          )
        )}
      </View>
    </View>
  );
}

/** A mark beside its words, or over them at the largest text. */
function useLine() {
  const over = marksOver(useTextScale());

  return [styles.line, useStacked() && styles.lineStacked, over && styles.lineOver];
}

function Line({ line: { mark, word, more } }: { line: WhoLine }) {
  const side = useMarkSize(16);

  return (
    <View style={useLine()}>
      <AtFirstLine on words={LINE} line={1.4} mark={side}>
        <WhoMark mark={mark} side={side} />
      </AtFirstLine>
      <Words size={LINE} line={1.4} weight="medium" figures accessible style={styles.grow}>
        {word}
        {more != null && (
          <Words size={LINE} line={1.4} ink={INK2} figures>
            {` · ${more}`}
          </Words>
        )}
      </Words>
    </View>
  );
}

function Updated({ head, words }: { head: string; words: string }) {
  const side = useMarkSize(16);

  return (
    <View style={[useLine(), styles.updated]}>
      <AtFirstLine on words={LINE} line={1.4} mark={side}>
        <WhoMark mark="updated" side={side} />
      </AtFirstLine>
      <View style={styles.grow}>
        <Words size={LINE} line={1.4} weight="semibold" accessible>
          {head}
        </Words>
        <Words size={LINE} line={1.4} ink={INK2} accessible>
          {words}
        </Words>
      </View>
    </View>
  );
}

/** Why nothing went, in red beside what it is about. The page says it aloud once, as it comes. */
export function Refused({ words, testID }: { words: string; testID?: string }) {
  const side = useMarkSize(16);
  const over = marksOver(useTextScale());
  const line = [styles.line, over && styles.lineOver];

  return (
    <View style={[line, styles.refused]} testID={testID ?? 'demo.automatic.who.refused'}>
      <AtFirstLine on words={LINE} line={1.4} mark={side}>
        <Mark name="warn" size={side} ink={tokens.colorBrokenText} weight={2.2} />
      </AtFirstLine>
      <Words
        size={LINE}
        line={1.4}
        weight="semibold"
        ink={tokens.colorBrokenText}
        accessible
        accessibilityRole="alert"
        style={styles.grow}
      >
        {words}
      </Words>
    </View>
  );
}

function TextAction({
  label,
  spoken,
  glyph,
  off,
  ends = false,
  onPress,
  testID,
}: {
  label: string;
  spoken: string;
  glyph?: KitGlyph;
  off: boolean;
  /** At the right of its row, and wide enough there to be found. */
  ends?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const side = useMarkSize(18);

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.text, ends && styles.textEnds, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      {glyph != null && <KitMark name={glyph} size={side} ink={tokens.colorAccent} weight={2.2} />}
      <PillWords
        size={15}
        line={1.2}
        weight="semibold"
        ink={tokens.colorAccent}
        style={styles.shrink}
      >
        {label}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  guest: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  guestStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 5, paddingVertical: 14 },
  column: { gap: 3 },
  columnStacked: { gap: 5 },
  caption: { paddingTop: 2 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  lineStacked: { gap: 10 },
  lineOver: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  updated: { paddingTop: 6 },
  refused: { paddingTop: 4 },
  actions: { alignItems: 'flex-start', gap: 8, paddingTop: 10 },
  offer: { gap: 4, paddingTop: 10 },
  end: { flexDirection: 'row', justifyContent: 'flex-end' },
  clear: { paddingRight: 78 },
  text: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  textEnds: { minWidth: 70, justifyContent: 'flex-end' },
});
