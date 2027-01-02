import { Animated, StyleSheet } from 'react-native';

const BAR_ENDS = 6;
const LEAST = 36;

/** iOS's own scroll bar goes a second after it shows, and here the way on may be out of sight with nothing cut off above it. */
export function StayingBar({
  at: { top, room, content },
  blank,
  down,
}: {
  at: { top: number; room: number; content: number };
  blank: number;
  down: Animated.Value;
}) {
  const hidden = content - room;
  if (room <= 0 || hidden <= blank) return null;
  const track = room - 2 * BAR_ENDS;
  const long = Math.max(LEAST, (track * room) / content);
  const translateY = down.interpolate({
    inputRange: [0, hidden],
    outputRange: [0, track - long],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={[styles.bar, { top: top + BAR_ENDS, height: long, transform: [{ translateY }] }]}
      pointerEvents="none"
      accessibilityElementsHidden
    />
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    right: 4,
    width: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(60, 60, 67, 0.45)',
  },
});
