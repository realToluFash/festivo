import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type Anchor,
  AnchoredMenu,
  anchorUnder,
  useAnchorFollowsTurn,
} from '../../components/SummaryOverlays.tsx';
import { tokens } from '../../theme/tokens.ts';
import { ToGuests } from '../guestList/GuestListParts.tsx';
import { BarWords, Dots, Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { ActionMark, CARD_SIDE, FittedWords, useRoom } from './GuestPageParts.tsx';
import type { Action, Menu } from './guestPageRules.ts';
import { useSpeech } from './GuestPageSpeech.tsx';
import { actionWords, story } from './guestPageWords.ts';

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

/** On the page beside a list whose search or filter leaves its guest out. */
function OutsideMark({ name }: { name: string }) {
  const { t } = useSpeech();
  const said = story(t, 'outsideSaid', { name });
  const icon = useMarkSize(16);
  const room = useRoom();
  useReadOut(said);

  return (
    <View
      style={[
        styles.outside,
        { minHeight: room(32), paddingLeft: room(10), paddingRight: room(12) },
      ]}
      accessible
      accessibilityLabel={said}
      testID="demo.guestPage.outside"
    >
      <Mark name="info" size={icon} ink={tokens.colorInkOnDark} weight={2.4} />
      <FittedWords size={14} line={1.25} weight="semibold" ink={tokens.colorInkOnDark}>
        {story(t, 'outside')}
      </FittedWords>
    </View>
  );
}

export function PaneBar({
  alone,
  outside,
  guest,
  passed,
  side,
  opener,
  open,
  onClose,
  onActions,
}: {
  alone: boolean;
  outside: boolean;
  guest: string;
  /** Its own name has scrolled under the bar, which then says it. */
  passed: boolean;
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
      {alone && <ToGuests onPress={onClose} />}
      <View style={[styles.grow, styles.start]}>
        {passed && (
          <BarWords
            size={17}
            weight="bold"
            tracking={-0.01}
            style={styles.shrink}
            accessibilityElementsHidden
            importantForAccessibility="no"
            testID="demo.guestPage.bar.name"
          >
            {guest}
          </BarWords>
        )}
        {outside && <OutsideMark name={guest} />}
      </View>
      {!alone && (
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
      )}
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
          accessibilityLabel={
            alone ? story(t, 'guestActions') : story(t, 'actionsFor', { name: guest })
          }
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
  pane,
  onChoose,
  onClose,
}: {
  open: boolean;
  startsOpen: boolean;
  opener: RefObject<ViewInstance | null>;
  name: string;
  menu: Menu;
  side: number;
  pane: boolean;
  onChoose: (action: Action) => void;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const frame = useWindowDimensions();
  const [at, setAt] = useState<Anchor | null>(null);
  const first = useRef<ViewInstance>(null);
  const settles = useRef(startsOpen);
  const icon = useMarkSize(20);
  const room = useRoom();
  const width = Math.min(room(317), frame.width - side * 2);

  const item = {
    minHeight: room(48),
    paddingVertical: room(6),
    paddingHorizontal: room(CARD_SIDE),
  };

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
      at={open && at != null ? { ...at, x: pane ? at.x : frame.width - side - at.width } : null}
      onClose={onClose}
      opener={opener}
      width={width}
      below={pane ? 6 : 0}
      first={first}
      head={
        <View
          style={{
            paddingTop: room(11),
            paddingBottom: room(9),
            paddingHorizontal: room(CARD_SIDE),
          }}
        >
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
            {index > 0 && <View style={[styles.band, { height: room(8) }]} />}
            {group.map((action, place) => (
              <View key={action}>
                {place > 0 && <View style={[styles.rule, { marginLeft: room(CARD_SIDE) }]} />}
                <Pressable
                  ref={index === 0 && place === 0 ? first : undefined}
                  onPress={() => onChoose(action)}
                  style={({ pressed }) => [styles.item, item, pressed && styles.itemPressed]}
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
  shrink: { flexShrink: 1, minWidth: 0 },
  start: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  outside: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    borderRadius: 22,
    ...jewelFill('topaz'),
  },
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
  items: { marginVertical: -tokens.spaceXs, borderTopWidth: 1, borderTopColor: BOARD.colorLine },
  band: { backgroundColor: BOARD.colorHairline },
  rule: { height: 1, backgroundColor: tokens.colorBorder },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemPressed: { backgroundColor: tokens.colorInset },
});
