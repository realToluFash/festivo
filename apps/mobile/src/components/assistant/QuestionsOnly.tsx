import { draftingBackWords } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { shortfallWay } from '../../kit/staffNotices.ts';
import { tokens } from '../../theme/tokens.ts';
import { AskOwner } from '../messages/WaysPast.tsx';
import { Text } from '../Text.tsx';

export interface QuestionsOnlyState {
  /** When drafting comes back without more credits. */
  back: Date;
  billing: boolean;
}

/** Out of credits, in an area whose flow drafts: no way to buy, no link, no other place named (Guideline 3.1.1). */
export function QuestionsOnly({
  only,
  event,
  today = new Date(),
}: {
  only: QuestionsOnlyState;
  event: { id: string; organisationId: string | null };
  today?: Date;
}) {
  const { t } = useTranslation();
  const way = shortfallWay(only.billing, event.organisationId);

  return (
    <View style={styles.credits} testID="assistant.questionsOnly">
      <Text size={14.5} weight="semibold" style={[styles.small, styles.ink]}>
        {t('assistant.draftingOff', {
          date: draftingBackWords(only.back, today, dateLocale()),
        })}
      </Text>
      {way === 'notInApp' && (
        <Text
          size={14.5}
          weight="medium"
          style={[styles.small, styles.secondary]}
          testID="assistant.questionsOnly.notInApp"
        >
          {t('eventMessages.creditsNotInApp')}
        </Text>
      )}
      {way === 'askOwner' && event.organisationId != null && (
        <View style={styles.start}>
          <AskOwner
            event={{ id: event.id, organisationId: event.organisationId }}
            pill="growing"
            testID="assistant.questionsOnly"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  credits: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionWash,
  },
  start: { alignItems: 'flex-start' },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  small: { lineHeight: 14.5 * 1.4 },
});
