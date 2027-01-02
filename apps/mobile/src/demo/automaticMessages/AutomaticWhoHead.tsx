import { StyleSheet, View } from 'react-native';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { PillWords, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { useGutter } from '../writeToGuests/WriteFrame.tsx';
import { type Hold, INK2 } from './AutomaticParts.tsx';
import type { Receipt } from './automaticReceipt.ts';
import { useWords } from './AutomaticSpeech.tsx';
import type { WhoPage } from './automaticWho.ts';
import { story } from './automaticWords.ts';

/** What a page leaves over a line it goes to. */
export const LINE_KEPT = 8;
const PANE = {
  landscape: { paddingTop: 24, paddingHorizontal: 40, maxWidth: 640 },
  portrait: { paddingTop: 20, paddingHorizontal: 24 },
};

/** Round a page of Who it reached: a phone's own gutter, or a column in the pane beside the list. */
export function useWhoInset(top: number) {
  const gutter = useGutter();
  const layout = useShellLayout();

  return layout === 'phone' ? { paddingTop: top, paddingHorizontal: gutter } : PANE[layout];
}

/** What the receipt is of. A message the planner wrote is named by the way back to it beside the list, and by its own title on a phone. */
export function WhoHead({
  receipt,
  page: { title, under },
  hold,
  onRule,
  onMessage,
}: {
  receipt: Receipt;
  page: WhoPage;
  hold: Hold;
  /** To the rule at the page's end, where the page has one. */
  onRule?: () => void;
  onMessage?: () => void;
}) {
  const { t } = useWords();
  const stacked = useStacked();
  const phone = useShellLayout() === 'phone';
  const clock = useMarkSize(22);
  const back = useMarkSize(18);
  const line = (
    <Words
      size={14}
      line={1.4}
      ink={INK2}
      figures
      accessible
      style={[styles.shrink, receipt === 'written' && !phone && styles.inset]}
    >
      {under}
    </Words>
  );
  if (receipt === 'written' && !phone)
    return (
      <View style={styles.message}>
        <Pressable
          ref={hold('who')}
          onPress={onMessage}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={story(t, 'backAloud', { destination: title })}
          testID="demo.automatic.who.message"
        >
          <KitMark name="back" size={back} ink={tokens.colorInk} weight={2.4} />
          <PillWords size={17} weight="bold" style={styles.shrink}>
            {title}
          </PillWords>
        </Pressable>
        {line}
      </View>
    );
  const heading = (
    <Words
      ref={hold('who')}
      size={receipt === 'written' ? 28 : 22}
      line={receipt === 'written' ? 1.1 : 1.2}
      weight="bold"
      tracking={receipt === 'written' ? -0.02 : -0.01}
      accessible
      accessibilityRole="header"
    >
      {title}
    </Words>
  );
  if (receipt === 'written')
    return (
      <View style={styles.written}>
        <View style={styles.title}>{heading}</View>
        {line}
      </View>
    );

  return (
    <View style={[styles.head, stacked && styles.stacked, onRule != null && styles.linked]}>
      <View style={styles.tile}>
        <MessageGlyph name="clock" size={clock} ink={tokens.colorAccent} weight={2.1} />
      </View>
      <View style={[styles.words, !stacked && styles.grow]}>
        {heading}
        <View style={[styles.under, stacked && styles.stacked]}>
          {line}
          {onRule != null && <RuleLink onPress={onRule} />}
        </View>
      </View>
    </View>
  );
}

function RuleLink({ onPress }: { onPress: () => void }) {
  const { t } = useWords();
  const stacked = useStacked();
  const down = useMarkSize(14);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.link,
        !stacked && styles.linkBeside,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={story(t, 'whenItGoesAloud')}
      testID="demo.automatic.who.rule"
    >
      <PillWords
        size={14}
        line={1.2}
        weight="semibold"
        ink={tokens.colorAccent}
        style={styles.shrink}
      >
        {story(t, 'whenItGoes')}
      </PillWords>
      <KitMark name="down" size={down} ink={tokens.colorAccent} weight={2.4} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  head: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  linked: { paddingBottom: 4 },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  tile: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: tokens.colorAccentTint,
  },
  words: { gap: 2 },
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
  },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  linkBeside: { marginVertical: -12, paddingLeft: 12 },
  written: { gap: 2 },
  title: { minHeight: 40, justifyContent: 'center' },
  message: { alignItems: 'flex-start', gap: 6 },
  back: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  inset: { paddingHorizontal: 4 },
});
