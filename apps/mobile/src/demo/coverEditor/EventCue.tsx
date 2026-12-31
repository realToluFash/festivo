import { useCallback, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';

import { useAnnounce } from '../../components/ReadOut.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { EVENT_LINE } from '../overviewStages/EventNamed.tsx';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import { FADE, KitMark } from './CoverEditorKit.tsx';
import { COLUMN_GAP, startsOut } from './coverEditorRules.ts';
import { useCoverWords } from './CoverSpeech.tsx';

export const CUE_ACROSS = 64;
const CUE_TALL = 56;

/** The way down to the event's name at the end of Crop photo's column and back to its top, where the name starts out of view with the column at its top (CE-17, sc-190510). */
export function useWayToEvent(said: string | null) {
  const say = useAnnounce();
  const reduced = useReducedMotion();
  const scale = useTextScale();
  const scroll = useRef<ScrollViewInstance>(null);
  const left = useRef(false);
  const [room, setRoom] = useState(0);
  const [line, setLine] = useState({ top: 0, foot: 0 });
  const [there, setThere] = useState(false);
  const out =
    said != null && startsOut({ ...line, first: EVENT_LINE * scale }, { room, fade: FADE });

  return {
    scroll,
    onRoom: setRoom,
    onLine: useCallback(({ nativeEvent }: LayoutChangeEvent) => {
      const { y, height } = nativeEvent.layout;
      setLine({ top: y, foot: y + height });
    }, []),
    /** A column brought back to its top by hand has the way down again. */
    onOffset: useCallback((offset: number) => {
      if (offset > 0) left.current = true;
      else if (left.current) {
        left.current = false;
        setThere(false);
      }
    }, []),
    cue: out
      ? {
          there,
          onPress: () => {
            left.current = false;
            setThere(!there);
            scroll.current?.scrollTo({ y: there ? 0 : line.top - COLUMN_GAP, animated: !reduced });
            if (!there) say(said);
          },
        }
      : null,
  };
}

/** A mark and no word, which the app allows here alone: it only moves the page, and the next press undoes it. */
export function EventCue({ there, onPress }: { there: boolean; onPress: () => void }) {
  const W = useCoverWords();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.cue, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={there ? W.toCrop : W.toEvent}
      testID="demo.coverEditor.editor.cue"
    >
      {there ? (
        <KitMark name="up" size={26} ink={tokens.colorInk} weight={2.6} />
      ) : (
        <View style={styles.mark}>
          <KitMark name="calendar" size={28} ink={tokens.colorInk} weight={2} />
          <View style={styles.about}>
            <KitMark name="info" size={17} ink={tokens.colorInk} weight={2.4} />
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cue: {
    width: CUE_ACROSS,
    height: CUE_TALL,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: CUE_TALL / 2,
    backgroundColor: tokens.colorCard,
  },
  mark: { width: 30, height: 28 },
  about: {
    position: 'absolute',
    right: -7,
    bottom: -6,
    width: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9.5,
    backgroundColor: tokens.colorCard,
  },
  pressed: { opacity: tokens.opacityPressed },
});
