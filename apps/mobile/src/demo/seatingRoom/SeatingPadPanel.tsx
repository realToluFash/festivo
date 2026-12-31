import type { ReactNode, Ref } from 'react';
import {
  Animated,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { usePullToClose, useRise } from '../layerHooks.ts';
import { AtFirstLine, Words } from '../overviewStages/StageMarks.tsx';
import { hidden } from './SeatingPadDrawing.tsx';
import { usePadGrown } from './SeatingPadWords.tsx';
import { INK2, shared } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { tied } from './seatingRoomWords.ts';

const CLOSE = 44;
const STAYS = () => undefined;

export function PanelHead({
  title,
  count = null,
  headingRef,
  onClose,
  children,
  testID,
}: {
  title: string;
  count?: string | null;
  headingRef: Ref<TextHandle>;
  onClose: () => void;
  /** Between the title and the way out. */
  children?: ReactNode;
  testID: string;
}) {
  const { t } = useSpeech();
  const grown = usePadGrown();

  return (
    <View style={[styles.head, grown && styles.headGrown]}>
      <Words
        ref={headingRef}
        size={20}
        line={1.25}
        weight="bold"
        tracking={-0.01}
        accessible
        accessibilityRole="header"
        accessibilityLabel={count == null ? title : `${title}, ${count}`}
        style={shared.grow}
      >
        {title}
        {count != null && (
          <Words size={17} ink={INK2} figures>
            {tied(` · ${count}`)}
          </Words>
        )}
      </Words>
      {children}
      <AtFirstLine on={grown} words={20} line={1.25} mark={CLOSE}>
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && shared.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('seating.close')}
          testID={`${testID}.close`}
        >
          <Glyph name="x" size={20} ink={tokens.colorInk} weight={2.2} />
        </Pressable>
      </AtFirstLine>
    </View>
  );
}

/** Beside the room, or under it with the iPad upright, where it is also pulled down to close. */
export function PadPanel({
  upright,
  tall,
  head,
  covered = false,
  style,
  onClose,
  children,
  testID,
}: {
  upright: boolean;
  /** How far it rises when it opens. */
  tall: number;
  /** Stays over what scrolls. */
  head: ReactNode;
  covered?: boolean;
  style: StyleProp<ViewStyle>;
  /** Null for what stays while there is anybody in it. */
  onClose: (() => void) | null;
  children: ReactNode;
  testID: string;
}) {
  const grown = usePadGrown();
  const rise = useRise(upright ? tall : 0);
  const pulled = usePullToClose(rise, upright && onClose != null, onClose ?? STAYS);

  return (
    <Animated.View
      style={[styles.panel, style, { transform: [{ translateY: rise }] }]}
      {...(onClose != null && { onAccessibilityEscape: onClose })}
      testID={testID}
    >
      <Behind covered={covered} style={styles.fill}>
        <View collapsable={false} {...pulled}>
          {upright && onClose != null && (
            <View style={[styles.grab, grown && styles.grabGrown]} {...hidden} />
          )}
          {head}
        </View>
        {children}
      </Behind>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  fill: { flex: 1 },
  grab: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    marginTop: 9,
    borderRadius: 3,
    backgroundColor: tokens.colorControlBorder,
  },
  grabGrown: { marginBottom: 9 },
  head: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 8,
  },
  headGrown: { alignItems: 'flex-start', paddingTop: 8, paddingBottom: 4 },
  close: { width: CLOSE, height: CLOSE, alignItems: 'center', justifyContent: 'center' },
});
