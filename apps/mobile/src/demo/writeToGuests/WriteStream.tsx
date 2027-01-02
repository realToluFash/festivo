import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  BarWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { type BodyHandle, LayerBody, useKeysAtFoot } from './WriteLayer.tsx';
import { MessageMark } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import type { Channel } from './writeRules.ts';
import { laterDate } from './writeLines.ts';

const INK2 = tokens.colorInkSecondary;
export const SENT_GREEN = '#1E9A64';
const WAITS = '#A83A06';
/** A pane this narrow has one thing to a row: an iPad’s with Assistant open. */
const SQUEEZED = 340;

export interface Stand {
  /** Its parts go one under another. */
  squeezed: boolean;
  side: number;
  keysUp: boolean;
}

/** One conversation or one message: its heading, its entries from the newest up, and where to write. At the largest text sizes all of it is one scroll. */
export function StreamPage({
  bar,
  renderHead,
  renderEntries,
  renderFoot,
  ends,
  testID,
}: {
  bar: ReactNode;
  renderHead: (stand: Stand) => ReactNode;
  renderEntries: (stand: Stand) => ReactNode;
  renderFoot: (stand: Stand) => ReactNode;
  /** Goes to the end as it changes. */
  ends: string | number;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const stacked = useStacked();
  const insets = useSafeAreaInsets();
  const keys = useKeysAtFoot();
  const [width, setWidth] = useState(0);
  const [tall, setTall] = useState(0);
  const body = useRef<BodyHandle>(null);
  const keysUp = keys > 0;
  const squeezed = !phone && width > 0 && width < SQUEEZED;
  const side = phone ? 20 : squeezed ? 16 : layout === 'landscape' ? 40 : 24;
  const stand: Stand = { squeezed, side, keysUp };
  const under = phone ? Math.max(insets.bottom, 12) : 28;
  useEndsAgain(body, ends, keysUp);

  if (stacked)
    return (
      <View
        style={[styles.fill, { paddingTop: phone ? insets.top : 0, paddingBottom: keys }]}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        testID={testID}
      >
        <LayerBody
          handle={body}
          foot={keysUp ? 16 : under + 8}
          startsAtEnd
          under={tall}
          testID="demo.write.stream"
        >
          <View onLayout={({ nativeEvent }) => setTall(nativeEvent.layout.height)}>
            {bar}
            {renderHead(stand)}
          </View>
          <View style={[styles.entries, { paddingHorizontal: side }]}>{renderEntries(stand)}</View>
          <View style={styles.footApart}>{renderFoot(stand)}</View>
        </LayerBody>
      </View>
    );

  return (
    <View
      style={[styles.fill, { paddingTop: phone ? insets.top : 0 }]}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      testID={testID}
    >
      {bar}
      {renderHead(stand)}
      <LayerBody handle={body} foot={10} startsAtEnd atFoot testID="demo.write.stream">
        <View style={[styles.entries, { paddingHorizontal: side }]}>{renderEntries(stand)}</View>
      </LayerBody>
      <View style={{ paddingBottom: keysUp ? keys : under }}>{renderFoot(stand)}</View>
    </View>
  );
}

function useEndsAgain(
  body: RefObject<BodyHandle | null>,
  ends: string | number,
  keysUp: boolean,
): void {
  const was = useRef({ ends, keysUp });
  const stacked = useStacked();

  useEffect(() => {
    const before = was.current;
    was.current = { ends, keysUp };
    if (before.ends !== ends || (!stacked && keysUp && !before.keysUp)) body.current?.stayAtEnd();
  }, [body, ends, keysUp, stacked]);
}

/** A page’s own way back, by the name of what it goes back to. */
export function BackPill({
  name,
  said,
  onPress,
  testID,
}: {
  name: string;
  said?: string;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useSpeech();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={said ?? t('outsideEvent.backTo', { name })}
      testID={testID}
    >
      <Glyph name="back" size={18} ink={tokens.colorInk} weight={2.4} />
      <BarWords size={15} weight="semibold">
        {name}
      </BarWords>
    </Pressable>
  );
}

/** One line over a day’s first entry. */
export function DayRule({ at }: { at: string }) {
  const speech = useSpeech();
  const { t, event } = speech;
  const day = laterDate(speech, at);
  const words = day === laterDate(speech, event.now) ? t('eventMessages.dayToday') : day;

  return (
    <View style={styles.day}>
      <View style={styles.dayLine} />
      <Words size={13} line={1.3} weight="semibold" ink={INK2} figures accessible>
        {words}
      </Words>
      <View style={styles.dayLine} />
    </View>
  );
}

export type Where = 'page' | Channel | 'delivered' | 'waits' | null;

/** A fact about an entry, under it: where it is, how it went there, or that it was seen. */
export function Meta({ mark, words, end }: { mark: Where; words: string; end: boolean }) {
  const side = useMarkSize(mark === 'delivered' ? 15 : 14);

  return (
    <View style={[styles.meta, end && styles.metaEnd]}>
      {mark != null && (
        <AtFirstLine on words={13} line={1.45} mark={side}>
          {mark === 'delivered' ? (
            <Delivered side={side} />
          ) : mark === 'waits' ? (
            <MessageGlyph name="clock" size={side} ink={WAITS} weight={2.4} />
          ) : (
            <MessageMark name={mark} size={side} />
          )}
        </AtFirstLine>
      )}
      <Words
        size={13}
        line={1.45}
        ink={INK2}
        figures
        accessible
        accessibilityLabel={words.replaceAll(' · ', '. ')}
        style={[styles.shrink, end && styles.toEnd]}
      >
        {words}
      </Words>
    </View>
  );
}

function Delivered({ side }: { side: number }) {
  return (
    <View
      style={[styles.delivered, { width: side, height: side, borderRadius: side / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <KitMark
        name="tick"
        size={Math.round(side * 0.62)}
        ink={tokens.colorInkOnDark}
        weight={3.4}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  back: {
    height: 44,
    maxWidth: '100%',
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: 7,
    paddingRight: 13,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  shrink: { flexShrink: 1, minWidth: 0 },
  entries: { gap: 12, paddingTop: 12 },
  footApart: { paddingTop: 12 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayLine: { flex: 1, height: 1, backgroundColor: '#E4E4EC' },
  meta: { maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  metaEnd: { alignSelf: 'flex-end' },
  toEnd: { textAlign: 'right' },
  delivered: { alignItems: 'center', justifyContent: 'center', backgroundColor: SENT_GREEN },
});
