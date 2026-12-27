import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type Anchor,
  AnchoredMenu,
  anchorUnder,
  useAnchorFollowsTurn,
} from '../../components/SummaryOverlays.tsx';
import { tokens } from '../../theme/tokens.ts';
import { BarWords, Dots, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { ActionMark } from './GuestPageParts.tsx';
import type { Action, Menu } from './guestPageRules.ts';
import { useSpeech } from './GuestPageSpeech.tsx';
import { actionWords, story } from './guestPageWords.ts';

const WIDTH = 317;

export function BarDots({
  opener,
  label,
  open,
  onPress,
  testID,
}: {
  opener?: RefObject<ViewInstance | null>;
  label: string;
  open: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={opener}
      onPress={onPress}
      style={({ pressed }) => [styles.round, open && styles.open, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      testID={testID}
    >
      <Dots />
    </Pressable>
  );
}

export function PaneBar({
  name,
  side,
  opener,
  open,
  onClose,
  onActions,
}: {
  name: string | null;
  side: number;
  opener: RefObject<ViewInstance | null>;
  open: boolean;
  onClose: () => void;
  onActions: (() => void) | null;
}) {
  const { t } = useSpeech();
  const close = t('switcher.close');

  return (
    <View style={[styles.pane, { paddingHorizontal: side }]}>
      <View style={styles.grow}>
        {name != null && (
          <BarWords
            size={17}
            weight="bold"
            tracking={-0.01}
            accessibilityElementsHidden
            importantForAccessibility="no"
            testID="demo.guestPage.bar.name"
          >
            {name}
          </BarWords>
        )}
      </View>
      <Pressable
        onPress={onClose}
        style={({ pressed }) => [styles.pill, styles.open, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={close}
        testID="demo.guestPage.close"
      >
        <BarWords size={15} line={1.25} weight="semibold" ink={tokens.colorAccent}>
          {close}
        </BarWords>
      </Pressable>
      {onActions != null && (
        <Pressable
          ref={opener}
          onPress={onActions}
          style={({ pressed }) => [
            styles.pill,
            styles.actions,
            open && styles.open,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={story(t, 'guestActions')}
          accessibilityState={{ expanded: open }}
          testID="demo.guestPage.actions"
        >
          <Dots size={18} />
          <BarWords size={15} line={1.25} weight="semibold">
            {story(t, 'actions')}
          </BarWords>
        </Pressable>
      )}
    </View>
  );
}

export function GuestMenu({
  open,
  startsOpen,
  opener,
  name,
  menu,
  side,
  onChoose,
  onClose,
}: {
  open: boolean;
  startsOpen: boolean;
  opener: RefObject<ViewInstance | null>;
  name: string;
  menu: Menu;
  side: number;
  onChoose: (action: Action) => void;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const frame = useWindowDimensions();
  const [at, setAt] = useState<Anchor | null>(null);
  const first = useRef<ViewInstance>(null);
  const settles = useRef(startsOpen);
  const icon = useMarkSize(20);
  const wide = useStacked();
  const width = Math.min(wide ? 420 : WIDTH, frame.width - side * 2);

  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const follow = useCallback((next: Anchor | null) => {
    setAt(next);
    if (next == null) close.current();
  }, []);

  useAnchorFollowsTurn(opener, open && at != null, follow);
  useEffect(() => {
    if (!open) return undefined;
    const wait = setTimeout(() => anchorUnder(opener, setAt), settles.current ? SETTLED_MS * 2 : 0);
    settles.current = false;

    return () => clearTimeout(wait);
  }, [open, opener]);

  return (
    <AnchoredMenu
      at={open && at != null ? { ...at, x: frame.width - side - at.width } : null}
      onClose={onClose}
      opener={opener}
      width={width}
      first={first}
      head={
        <View style={styles.head}>
          <Words
            size={13}
            weight="semibold"
            ink={tokens.colorInkSecondary}
            accessible
            accessibilityRole="header"
          >
            {name}
          </Words>
        </View>
      }
      testID="demo.guestPage.menu"
    >
      <View style={styles.items}>
        {menu.map((group, index) => (
          <View key={group[0]}>
            {index > 0 && <View style={styles.band} />}
            {group.map((action, place) => (
              <View key={action}>
                {place > 0 && <View style={styles.rule} />}
                <Pressable
                  ref={index === 0 && place === 0 ? first : undefined}
                  onPress={() => onChoose(action)}
                  style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={actionWords(t, action)}
                  testID={`demo.guestPage.menu.${action}`}
                >
                  <Words size={17} style={styles.grow}>
                    {actionWords(t, action)}
                  </Words>
                  <ActionMark action={action} size={icon} ink={tokens.colorInkSecondary} />
                </Pressable>
              </View>
            ))}
          </View>
        ))}
      </View>
    </AnchoredMenu>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  open: { backgroundColor: tokens.colorAccentTint },
  pane: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 8,
  },
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
  },
  actions: { backgroundColor: tokens.colorCard },
  head: { paddingTop: 11, paddingBottom: 10, paddingHorizontal: 16 },
  items: { marginVertical: -tokens.spaceXs, borderTopWidth: 1, borderTopColor: BOARD.colorLine },
  band: { height: 8, backgroundColor: BOARD.colorHairline },
  rule: { height: 1, marginLeft: 16, backgroundColor: tokens.colorBorder },
  item: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  itemPressed: { backgroundColor: tokens.colorInset },
});
