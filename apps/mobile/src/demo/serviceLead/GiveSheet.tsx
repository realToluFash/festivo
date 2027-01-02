import type { FloorRead, RoomAlertRead } from '@soirely/domain';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { StationSheet } from '../kitchenStation/StationSheets.tsx';
import { Chevron, Words } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Card, Hair, INK2, Strip } from '../serviceNext/NextKit.tsx';
import { spoken } from '../serviceNext/nextWords.ts';
import { StepPress } from '../serviceNext/StepPress.tsx';
import { PressZone, usePress } from '../serviceNext/PressZone.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { PersonDisc } from './LeadKit.tsx';
import type { Now } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { nameOfTable } from './leadWorld.ts';

const UPRIGHT = 480;

/** Who a paused tray goes to: one press on a name gives it. */
export function GiveSheet({
  floor,
  alert,
  now,
  asked,
  acts,
}: {
  floor: FloorRead;
  alert: Extract<RoomAlertRead, { kind: 'paused' }>;
  now: Now;
  /** Which opening this is: a name takes no press in its first half second. */
  asked: number;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const trays = floor.courses.flatMap((course) => course.trays ?? []).filter((one) => !one.done);
  const table = floor.courses[0]?.tables.find(({ key }) => key === alert.table);
  const section = table?.section?.name ?? '';
  const others = (table?.people ?? []).filter(({ id }) => id !== alert.waiter?.id);

  return (
    <StationSheet
      title={t('service.going.giveTitle', { table: nameOfTable(alert.table) })}
      line={t('service.going.giveLine', {
        waiter: alert.waiter?.name ?? t('service.unnamed'),
        section,
        lead: alert.pausedBy?.name ?? '',
      })}
      close={t('service.going.cancel')}
      onClose={acts.close}
      form={{ beside: 'dimmed', dialog: UPRIGHT }}
      testID="lead.give"
    >
      {now.failed === 'give' && (
        <Strip
          look="ruby"
          glyph="failed"
          words={t('service.going.failed')}
          testID="lead.give.failed"
        />
      )}
      <PressZone stands={asked} strict isNew>
        <Card style={styles.card}>
          {others.length === 0 ? (
            <View style={styles.nobody}>
              <Words size={15} line={1.4} ink={INK2} accessible>
                {t('service.going.nobodyElse', { section })}
              </Words>
              <StepPress
                label={t('service.room.alerts.team')}
                kind="second"
                onPress={() => acts.tab(t('service.room.alerts.team'))}
                testID="lead.give.team"
              />
            </View>
          ) : (
            others.map(({ id, name }, at) => {
              const tray = trays.find((one) => one.waiter?.id === id);
              const hand =
                tray == null
                  ? t('service.going.noTrayInHand')
                  : t('service.going.inHand', { table: nameOfTable(tray.table) });

              return (
                <Fragment key={id}>
                  {at > 0 && <Hair inset={48} />}
                  <Person {...{ id, name, hand }} onGive={acts.give} />
                </Fragment>
              );
            })
          )}
        </Card>
      </PressZone>
    </StationSheet>
  );
}

function Person({
  id,
  name,
  hand,
  onGive,
}: {
  id: string;
  name: string;
  hand: string;
  onGive: (to: string) => void;
}) {
  const press = usePress();

  return (
    <Pressable
      onPress={() => press(() => onGive(id))}
      style={({ pressed }) => [styles.person, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken([name, hand])}
      testID={`lead.give.${id}`}
    >
      <PersonDisc name={name} size={36} words={16} />
      <View style={styles.words}>
        <Words size={16} line={1.3} weight="semibold">
          {name}
        </Words>
        <Words size={14} line={1.35} ink={INK2} figures>
          {hand}
        </Words>
      </View>
      <Chevron />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 2, paddingBottom: 2 },
  nobody: { gap: 12, paddingVertical: 12 },
  person: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  words: { flex: 1, minWidth: 0, gap: 1 },
  pressed: { opacity: 0.6 },
});
