import { formatTimeOfDay } from '@soirely/domain';
import { type Href, router } from 'expo-router';
import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { ageWords } from '../../kit/budgetAge.ts';
import { monthDay } from '../../kit/dueNow.ts';
import { EVENT_AREA, OPENS_DUE } from '../../kit/eventNav.ts';
import { type ReminderDueSeen, reminderRows, withPaid } from '../../kit/reminderDue.ts';
import { useReminderDue } from '../../kit/useReminderDue.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { tokens } from '../../theme/tokens.ts';
import type { ScreenReaderTarget } from '../screenReaderFocus.ts';
import { Line, RowShapes, TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import { AlertBox } from './BudgetParts.tsx';
import { DueNowSheet } from './DueNow.tsx';

/** A payment reminder's Due now in the app (sc-102309): the payments it named, as they are now, each paid in one tap, and no total. Nothing read here stays on the device once it closes. */
export function ReminderDueNow({
  reminderId,
  kind,
  now,
  onClose,
}: {
  reminderId: string;
  kind: LayoutKind;
  now: Date;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { seen, read, answered } = useReminderDue(reminderId);
  const [opener] = useState<RefObject<ScreenReaderTarget | null>>(() => ({ current: null }));
  const shown = seen.kind === 'shown' ? seen : null;
  const sheet = shown?.sheet ?? null;

  return (
    <DueNowSheet
      open
      from={{
        rows: sheet == null ? null : reminderRows(sheet),
        instead: <NoRows seen={seen} retry={read} />,
        can: shown?.live === true,
        readOnly: sheet?.readOnly === true,
        confirmed: shown != null && shown.live && !shown.getting,
        live: shown?.live ?? true,
        getting: shown?.getting ?? false,
        failed: shown?.failed ?? false,
        asOf:
          shown == null
            ? ''
            : t(shown.failed ? 'eventBudget.dueNow.notUpdated' : 'eventBudget.dueNow.asOf', {
                time: formatTimeOfDay(shown.at, locale),
                age: ageWords(shown.at, now, locale),
              }),
        overdueWord: t('eventBudget.reminder.overdueLast'),
        settledWords: t('eventBudget.reminder.settled'),
        above: sheet != null && (
          <Text size={15} weight="medium" style={styles.secondary}>
            {t(
              sheet.events.length > 1
                ? 'eventBudget.reminder.sublineAcross'
                : 'eventBudget.reminder.subline',
              {
                day: monthDay(sheet.sentOn, locale),
                count: sheet.rows.length,
                events: sheet.events.length,
              },
            )}
          </Text>
        ),
        below: sheet?.events.map((event) => (
          <TextAction
            key={event.id}
            label={t('eventBudget.reminder.everythingDue', { event: event.name })}
            onPress={() =>
              router.replace(`/events/${event.id}?${EVENT_AREA}=budget&${OPENS_DUE}=1` as Href)
            }
            testID={`budget.dueNow.everything.${event.id}`}
          />
        )),
        retry: read,
        wrote: (paymentId, paid) => answered((was) => withPaid(was, paymentId, paid)),
      }}
      kind={kind}
      locale={locale}
      opener={opener}
      onClose={onClose}
    />
  );
}

/** Before there are rows: loading, not loaded, or a reminder with nothing the reader holds the budget on. */
function NoRows({ seen, retry }: { seen: ReminderDueSeen; retry: () => void }) {
  const { t } = useTranslation();

  if (seen.kind === 'failed')
    return (
      <>
        <AlertBox text={t('eventBudget.reminder.notLoaded')} />
        <TextAction label={t('frame.tryAgain')} onPress={retry} testID="budget.dueNow.retry" />
      </>
    );

  if (seen.kind === 'notFound')
    return (
      <>
        <Text size={16} weight="medium" accessibilityRole="header" style={styles.notFound}>
          {t('eventBudget.reminder.notFound')}
        </Text>
        <TextAction
          label={t('eventBudget.reminder.goToEvents')}
          onPress={() => router.replace('/events')}
          testID="budget.dueNow.events"
        />
      </>
    );

  return (
    <>
      <Line text={t('eventBudget.reminder.loading')} />
      <RowShapes count={4} />
    </>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  notFound: { lineHeight: 20 * 1.25 },
});
