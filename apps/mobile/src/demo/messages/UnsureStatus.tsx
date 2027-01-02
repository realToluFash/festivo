import { type Ref, type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { BigButton } from '../../components/messages/BigButton.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Draft } from './MessagesModel.ts';
import { UNSURE_SEND_WORDS, type Unsure, unsureLine } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const MOVE_MS = 350;

/** The product's UnconfirmedSend, with a button whose label wraps at the largest text rather than running past the edge (sc-221370). */
export function UnsureStatus({
  unsure,
  statusRef,
  onCheck,
}: {
  unsure: Unsure;
  statusRef?: Ref<ViewInstance> | undefined;
  onCheck: () => void;
}) {
  const looking = unsure.lookIn != null;

  return (
    <View style={styles.part}>
      <View style={styles.row} testID="messages.check.unsure">
        <View style={styles.mark}>
          <Glyph name="clock" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
        </View>
        <Text size={14} weight="semibold" style={styles.line}>
          {unsureLine(unsure)}
        </Text>
      </View>
      <View style={styles.action}>
        <BigButton
          ref={statusRef}
          label={UNSURE_SEND_WORDS[unsure.language].check}
          onPress={onCheck}
          dim={looking}
          busy={looking}
          testID="messages.check.status"
        />
      </View>
    </View>
  );
}

/** An unconfirmed follow-up beside the box (sc-221370): each lookup and what it found is said once, and focus goes where the outcome's action is. */
export function useBesideSaid({
  draft,
  beside,
  locale,
  refs,
}: {
  draft: Draft;
  beside: boolean;
  locale: string;
  refs: Record<'cancel' | 'retry', RefObject<ViewInstance | null>> & {
    head: RefObject<TextHandle | null>;
  };
}): void {
  const unsure = beside ? draft.unsure : undefined;
  const looking = unsure?.lookIn != null;
  const was = useRef(unsure);

  const onChange = useEffectEvent((before: Unsure | undefined) => {
    if (before == null) return undefined;
    if (unsure != null) return readOut(unsureLine(unsure));
    const said = draft.step === 'failed' ? null : foundSaid(draft, locale);
    if (said != null && draft.step !== 'countdown')
      return sayThenMove(said, () => moveScreenReaderFocus(refs.head.current));
    if (said != null) readOut(said);
    const to = draft.step === 'failed' ? refs.retry : refs.cancel;
    const timer = setTimeout(() => moveScreenReaderFocus(to.current), MOVE_MS);

    return () => clearTimeout(timer);
  });

  const tries = unsure?.tries;
  useEffect(() => {
    const before = was.current;
    was.current = unsure;

    return onChange(before);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsure != null, looking, tries]);
}

const styles = StyleSheet.create({
  part: { gap: tokens.spaceMd },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  mark: { paddingTop: tokens.spaceHair },
  line: { flex: 1, minWidth: 0, lineHeight: 14 * 1.45 },
  action: { alignItems: 'flex-start' },
});
