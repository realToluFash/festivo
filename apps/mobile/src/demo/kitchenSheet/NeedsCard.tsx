import type { TFunction } from 'i18next';
import type { Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { Panel, SectionHead } from '../../components/TodayParts.tsx';
import { type ConversationCountsRead, type EventNeed, needsSummary } from '../../kit/eventNeeds.ts';
import { tokens } from '../../theme/tokens.ts';

export interface OpenNeed {
  /** The key of the row that is a button. */
  key: string;
  glyph: GlyphName;
  onOpen: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}

/** Needs you with rows that open their area: Share tables (sc-209020) and the kitchen's (sc-209019) look and read as the Messages entry does. */
export function NeedsCard({
  rows,
  opens,
  messages,
  onOpenMessages,
  t,
}: {
  rows: readonly EventNeed[];
  opens: readonly OpenNeed[];
  messages: ConversationCountsRead | null;
  onOpenMessages: () => void;
  t: TFunction;
}) {
  const { entry, total, heading } = needsSummary(rows.length, 'loaded', messages, t);

  return (
    <View testID="event.needsYou">
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={heading}
        testID="event.needsYou.heading"
      >
        <SectionHead
          title={t('todayScreen.needsYou')}
          {...(total != null && total > 0 ? { count: total } : {})}
          top={0}
        />
      </View>
      <Panel>
        {entry != null && (
          <OpenRow
            glyph="chat"
            title={t('eventNav.messages')}
            line={entry.words}
            label={entry.name}
            last={rows.length === 0}
            onPress={onOpenMessages}
            testID="event.needsYou.messages"
          />
        )}
        {rows.map((need, index) => {
          const last = index === rows.length - 1;
          const label = t('todayScreen.needRowHere', { title: need.title, due: need.due });
          const open = opens.find((one) => one.key === need.key);

          return open != null ? (
            <OpenRow
              key={need.key}
              glyph={open.glyph}
              title={need.title}
              line={need.due}
              late={need.late}
              label={label}
              last={last}
              onPress={open.onOpen}
              {...(open.ref == null ? {} : { ref: open.ref })}
              testID={open.testID}
            />
          ) : (
            <View
              key={need.key}
              style={[styles.row, !last && styles.ruled]}
              accessible
              accessibilityLabel={label}
              testID="event.needsYou.row"
            >
              <Text size={16} weight="semibold">
                {need.title}
              </Text>
              <Due words={need.due} late={need.late} />
            </View>
          );
        })}
      </Panel>
    </View>
  );
}

function OpenRow({
  glyph,
  title,
  line,
  late = false,
  label,
  last,
  onPress,
  ref,
  testID,
}: {
  glyph: GlyphName;
  title: string;
  line: string;
  late?: boolean;
  label: string;
  last: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      style={({ pressed }) => [
        styles.row,
        styles.entry,
        !last && styles.ruled,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <View style={styles.mark}>
        <Glyph name={glyph} size={20} ink={tokens.colorAccentText} weight={2.2} />
      </View>
      <View style={styles.fill}>
        <Text size={16} weight="semibold">
          {title}
        </Text>
        <Due words={line} late={late} />
      </View>
      <Glyph name="chevron" size={16} ink={tokens.colorInkSecondary} weight={2.4} />
    </Pressable>
  );
}

function Due({ words, late }: { words: string; late: boolean }) {
  return (
    <View style={styles.due}>
      {late && <Glyph name="clock" size={13} ink={tokens.colorBroken} weight={2.4} />}
      <Text
        size={14}
        weight={late ? 'semibold' : 'medium'}
        style={late ? styles.late : styles.secondary}
      >
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  late: { color: tokens.colorBroken },
  ruled: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  row: { gap: tokens.spaceHair, paddingVertical: tokens.spaceLg },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacePillEnd,
    minHeight: tokens.sizeHit,
  },
  due: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  mark: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    backgroundColor: tokens.colorAccentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
