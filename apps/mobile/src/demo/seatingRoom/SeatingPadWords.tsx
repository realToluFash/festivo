import { type ComponentProps, type ReactNode, type Ref, useContext, useState } from 'react';
import {
  type LayoutChangeEvent,
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { CappedWholeWords } from '../../components/Title.tsx';
import { stacksOnTablet } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { tied } from './seatingRoomWords.ts';

/** From the accessibility sizes on, what shared a line or a table on the iPad takes lines of its own. */
export function usePadGrown(): boolean {
  return stacksOnTablet(Platform.OS, useTextScale());
}

type WordsProps = Omit<ComponentProps<typeof Words>, 'children' | 'style' | 'tracking'>;

/** One text in the room it is given: from the accessibility sizes on, one with a word wider than that is drawn smaller, never broken. */
function Whole({
  room,
  size,
  line = 1.3,
  ink = tokens.colorInk,
  figures = false,
  maxFontSizeMultiplier,
  centred = false,
  children,
  ...rest
}: WordsProps & { room: number; centred?: boolean; children: string }) {
  return (
    <CappedWholeWords
      size={size}
      line={line}
      room={room}
      under={maxFontSizeMultiplier == null ? undefined : size * maxFontSizeMultiplier}
      breakAfterHyphens
      accessible={false}
      style={[{ color: ink }, figures && styles.figures, centred && styles.centred]}
      {...rest}
    >
      {children}
    </CappedWholeWords>
  );
}

function useRoom() {
  const [room, setRoom] = useState(0);

  return {
    room,
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => setRoom(nativeEvent.layout.width),
  };
}

/** Words that are never broken in two, however narrow the card or the panel they stand in. */
export function PadWords({
  style,
  children,
  ...words
}: WordsProps & { style?: StyleProp<ViewStyle>; children: string }) {
  const grown = usePadGrown();
  const { room, onLayout } = useRoom();
  if (!grown)
    return (
      <Words {...words} style={style}>
        {children}
      </Words>
    );

  return (
    <View style={style} onLayout={onLayout}>
      <Whole {...words} room={room}>
        {children}
      </Whole>
    </View>
  );
}

/** Smaller words beside larger ones that run to several lines: at the middle of the first. */
export function BesideFirstLine({
  size,
  line = 1.3,
  children,
}: {
  /** The size of the words it stands beside. */
  size: number;
  line?: number;
  children: ReactNode;
}) {
  const scale = useTextScale();
  const cap = useContext(TitleCap) ?? Infinity;

  return (
    <View style={{ minHeight: Math.min(size * scale, cap) * line, justifyContent: 'center' }}>
      {children}
    </View>
  );
}

const VERB_MOST = 31;

/** In a narrow bar its verb stops growing sooner, so Enregistrer fits beside the way back and the title. */
export function BesideVerb({ children }: { children: ReactNode }) {
  const cap = useContext(TitleCap);

  return (
    <TitleCap.Provider value={cap == null ? cap : Math.min(cap, VERB_MOST)}>
      {children}
    </TitleCap.Provider>
  );
}

const DOT = ' · ';
const DOT_ROOM = 0.86;

/** Facts with a dot between them. From the accessibility sizes on, one that goes to the next line leaves its dot out; in the middle of a page each has a line of its own. */
export function PadFacts({
  centred = false,
  accessible = false,
  accessibilityRole,
  ref,
  style,
  children,
  ...words
}: Omit<WordsProps, 'ref'> & {
  centred?: boolean;
  ref?: Ref<TextHandle> | undefined;
  style?: StyleProp<ViewStyle>;
  children: string;
}) {
  const grown = usePadGrown();
  const { room, onLayout } = useRoom();
  const gap = Math.round(words.size * DOT_ROOM * Math.min(useTextScale(), 3));
  if (!grown)
    return (
      <Words
        {...words}
        ref={ref}
        accessible={accessible}
        accessibilityRole={accessibilityRole}
        style={[style, centred && styles.centred]}
      >
        {tied(children)}
      </Words>
    );
  const facts = children.split(DOT);
  const across = room > 0 ? room + gap : '100%';

  return (
    <View
      ref={ref as Ref<ViewInstance>}
      style={style}
      onLayout={onLayout}
      {...(accessible && { accessible, accessibilityRole, accessibilityLabel: children })}
    >
      {centred ? (
        facts.map((fact) => (
          <Whole key={fact} {...words} room={room} centred>
            {tied(fact)}
          </Whole>
        ))
      ) : (
        <View style={styles.clipped}>
          <View style={[styles.facts, { marginLeft: -gap, width: across }]}>
            {facts.map((fact, index) => (
              <View key={`${index}.${fact}`} style={{ paddingLeft: gap, maxWidth: across }}>
                {index > 0 && (
                  <Words {...words} style={[styles.dot, { width: gap }]}>
                    ·
                  </Words>
                )}
                <Whole {...words} room={room}>
                  {tied(fact)}
                </Whole>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { fontVariant: ['tabular-nums'] },
  centred: { textAlign: 'center' },
  clipped: { overflow: 'hidden' },
  facts: { flexDirection: 'row', flexWrap: 'wrap' },
  dot: { position: 'absolute', left: 0, top: 0, textAlign: 'center' },
});
