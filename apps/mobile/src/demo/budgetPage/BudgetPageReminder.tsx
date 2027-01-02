import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { TintDisc, Words } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Heading } from './BudgetPageParts.tsx';
import { cardOf } from './budgetPageLines.ts';
import type { Reminder } from './budgetPageRules.ts';
import { useSpeech } from './BudgetPageSpeech.tsx';

const POPOVER = 380;

export function ReminderCard({
  reminder,
  onPress,
  ref,
}: {
  reminder: Reminder;
  onPress: () => void;
  ref: Ref<ViewInstance>;
}) {
  const { title, rows, last, foot } = cardOf(useSpeech(), reminder);
  const lines = [...rows, ...(last == null ? [] : [last]), foot];

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={[title, ...lines].join('. ')}
      testID="demo.budget.reminder"
    >
      <TintDisc glyph="wallet" />
      <View style={styles.words}>
        <Words size={17} line={1.3} weight="semibold">
          {title}
        </Words>
        {lines.map((line) => (
          <Words key={line} size={13} line={1.4} ink={tokens.colorInkSecondary} figures>
            {line}
          </Words>
        ))}
      </View>
    </Pressable>
  );
}

/** Under the bell of an iPad, over whichever page is open. */
export function ReminderPopover(props: Parameters<typeof ReminderCard>[0]) {
  const { t } = useSpeech();

  return (
    <View style={styles.popover} testID="demo.budget.notifications">
      <View style={styles.popoverHead}>
        <Heading>{t('notifications.heading')}</Heading>
      </View>
      <ReminderCard {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  card: {
    flexDirection: 'row',
    gap: tokens.spaceLg,
    padding: 16,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  words: { flex: 1, minWidth: 0, gap: 5 },
  popover: {
    width: POPOVER,
    gap: 10,
    padding: 14,
    borderRadius: LOOK.radiusLayer,
    backgroundColor: LOOK.page,
    boxShadow: LOOK.layer,
  },
  popoverHead: { paddingHorizontal: 6 },
});
