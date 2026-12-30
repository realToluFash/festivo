import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { SmallSheet } from './AddingGuestsLayer.tsx';
import { LinkButton, WideButton } from './AddingGuestsParts.tsx';
import { type notAddedWords, waysToMakeRoom } from './addingGuestsRoom.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

/** One question to the event's owners, asked wherever its button is and answered in both places. */
export interface OwnersAsk {
  asking: boolean;
  /** What it says once it is sent, in the button's place. */
  sent: string | null;
  sentRef: Ref<ViewInstance>;
  onAsk: () => void;
}

/** Add pressed for more people than the plan has room for: who was not added, and what would make room. */
export function NotAdded({
  words: { line, title, raised, figure, lift, way },
  owners: { asking, sent, sentRef, onAsk },
  onBack,
}: {
  words: ReturnType<typeof notAddedWords>;
  owners: OwnersAsk;
  onBack: () => void;
}) {
  const { t } = useSpeech();

  return (
    <SmallSheet
      title={t('fromContacts.notAddedTitle')}
      onClose={onBack}
      cancels={false}
      testID="demo.addingGuests.notAdded"
    >
      <View style={styles.inside}>
        <Words size={16} line={1.45} weight="semibold" accessible>
          {line}
        </Words>
        <Words size={15} line={1.35} weight="bold" accessible>
          {title}
        </Words>
        {raised != null && (
          <Words size={15} line={1.4} accessible>
            {raised}
          </Words>
        )}
        <Words
          size={14}
          line={1.4}
          weight="medium"
          ink={tokens.colorInkSecondary}
          figures
          accessible
        >
          {figure}
        </Words>
        <Done words={t('fromContacts.listKept')} />
        <View style={styles.ways}>
          {waysToMakeRoom(t).map((words) => (
            <View key={words} style={styles.way}>
              <Words size={15} line={1.4}>
                ·
              </Words>
              <Words size={15} line={1.4} accessible style={styles.grow}>
                {words}
              </Words>
            </View>
          ))}
        </View>
        {lift != null && (
          <Words size={15} line={1.4} accessible>
            {lift}
          </Words>
        )}
        {way === 'inApp' && (
          <Words size={15} line={1.4} accessible>
            {t('limitReached.inApp')}
          </Words>
        )}
        {way === 'ask' && sent == null && (
          <LinkButton
            label={t('limitReached.askOwner')}
            busy={asking}
            onPress={onAsk}
            testID="demo.addingGuests.notAdded.ask"
          />
        )}
        {way === 'ask' && sent != null && (
          <View ref={sentRef} accessible accessibilityLabel={sent}>
            <Done words={sent} heard={false} />
          </View>
        )}
        <WideButton
          label={t('fromContacts.backToList')}
          kind="main"
          style={styles.back}
          onPress={onBack}
          testID="demo.addingGuests.notAdded.back"
        />
      </View>
    </SmallSheet>
  );
}

function Done({ words, heard = true }: { words: string; heard?: boolean }) {
  const mark = useMarkSize(16);

  return (
    <View style={styles.done}>
      <AtFirstLine on words={14.5} line={1.4} mark={mark}>
        <KitMark name="tick" size={mark} ink={BOARD.colorReady} weight={2.6} />
      </AtFirstLine>
      <Words size={14.5} line={1.4} weight="semibold" accessible={heard} style={styles.grow}>
        {words}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { gap: 10, paddingTop: 4, paddingHorizontal: 20 },
  grow: { flex: 1, minWidth: 0 },
  done: { flexDirection: 'row', gap: 8 },
  ways: { gap: 4 },
  way: { flexDirection: 'row', gap: 8 },
  back: { marginTop: 6 },
});
