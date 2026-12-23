import type { SeatingPlan } from '@soirely/api-client';
import {
  type TrayFilter,
  type WaitingParty,
  groupOf,
  initialsOf,
  partyTitle,
  peopleInParties,
  peopleInParty,
  seatingName,
  shownParties,
} from '@soirely/domain';
import { useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { trayChips, withoutSeat } from '../../kit/seatingList.ts';
import { tokens } from '../../theme/tokens.ts';
import { Field, TextField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { OnOffSwitch } from '../OnOffSwitch.tsx';
import { Avatar } from '../SettingsParts.tsx';
import { Row, RowList, TextAction } from '../SummaryRows.tsx';
import { SeatingRevealContext } from './seatingReveal.ts';
import { AccessRequests } from './SeatingRequests.tsx';
import { CountBadge } from './SeatingMarks.tsx';
import { Text } from '../Text.tsx';

/** Without a seat (sc-4016): on a phone shut, one row naming its parties; open, the switch while anyone undecided is without a seat, search, group chips and a row per party. Empty, it says why, and the no-match line shows only when a search or group hides everyone (sc-5033, 12 Dec 2026). */
export function SeatingTray({
  plan,
  open,
  fixed = false,
  filter,
  picked,
  readOnly,
  onOpen,
  onFilter,
  onPick,
}: {
  plan: SeatingPlan;
  open: boolean;
  fixed?: boolean;
  filter: TrayFilter;
  picked: string | null;
  readOnly: boolean;
  onOpen: (open: boolean) => void;
  onFilter: (filter: TrayFilter) => void;
  onPick: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const reveal = useContext(SeatingRevealContext);
  const pickedRow = useRef<ViewInstance>(null);
  const requests = useRef<ViewInstance>(null);

  useEffect(() => {
    if (reveal == null || picked == null) return;
    const frame = requestAnimationFrame(() => reveal(requests.current, pickedRow.current));
    return () => cancelAnimationFrame(frame);
  }, [picked, reveal]);
  const { parties, coming, undecided } = withoutSeat(plan.guests);
  const title = (party: WaitingParty) => partyTitle(t, party);
  const listed = parties.filter((party) => filter.unsure || party.lead.reply === 'coming');
  const shown = shownParties(parties, filter);
  const count = peopleInParties(shown);
  const unsureSwitch = undecided > 0 && (
    <View style={styles.switchRow}>
      <Text size={14.5} weight="semibold" style={styles.grow}>
        {t('seating.showUnsure')}
      </Text>
      <OnOffSwitch
        on={filter.unsure}
        words={{ on: t('seating.on'), off: t('seating.off') }}
        label={t('seating.showUnsure')}
        onChange={(unsure) => onFilter({ ...filter, unsure })}
        testID="seating.unsure"
      />
    </View>
  );
  const head = (n: number) =>
    fixed ? (
      <View style={styles.head} testID="seating.trayHead">
        <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
          {t('seating.withoutSeat')}
        </Text>
        <Text size={18} weight="bold" style={styles.figures}>
          {String(n)}
        </Text>
      </View>
    ) : (
      <Text size={17} weight="bold" accessibilityRole="header" style={styles.figures}>
        {t('seating.listTab', { word: t('seating.withoutSeat'), n })}
      </Text>
    );

  if (listed.length === 0)
    return (
      <View style={styles.gap} testID="seating.tray">
        {unsureSwitch}
        {head(0)}
        <Text size={13} weight="medium" style={[styles.secondary, styles.small]}>
          {t(
            plan.guests.some((guest) => guest.reply === 'coming')
              ? 'seating.everyoneSeated'
              : 'seating.nobodyComing',
          )}
        </Text>
      </View>
    );

  const heading = `${t('seating.withoutSeat')}, ${t('seating.trayCount', { n: count })}`;

  if (!open && coming > 0)
    return (
      <View style={styles.gap} testID="seating.tray">
        <Row
          title={t('seating.withoutSeat')}
          line={shown.map(title).join(', ') || undefined}
          lead={<CountBadge n={count} />}
          opens
          onPress={() => onOpen(true)}
          accessibilityLabel={heading}
          accessibilityState={{ expanded: false }}
          testID="seating.without"
        />
      </View>
    );

  return (
    <View style={styles.gap} testID="seating.tray">
      {unsureSwitch}
      {fixed || coming === 0 ? (
        head(count)
      ) : (
        <Pressable
          onPress={() => onOpen(false)}
          style={styles.foldHead}
          accessibilityRole="button"
          accessibilityLabel={heading}
          accessibilityState={{ expanded: true }}
          testID="seating.without"
        >
          <Text size={17} weight="bold" accessible={false} style={[styles.grow, styles.figures]}>
            {t('seating.listTab', { word: t('seating.withoutSeat'), n: count })}
          </Text>
          <View style={styles.foldMark}>
            <Glyph name="chevron" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
          </View>
        </Pressable>
      )}
      {filter.unsure && undecided > 0 && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('seating.moreUnsure', { count: undecided })}
        </Text>
      )}
      <Field label={t('seating.searchByName')}>
        <TextField
          value={filter.search}
          placeholder={t('seating.searchByName')}
          returnKeyType="search"
          onChangeText={(search) => onFilter({ ...filter, search })}
          accessibilityLabel={t('seating.searchByName')}
          testID="seating.search"
        />
      </Field>
      {trayChips(listed).length > 0 && (
        <View style={styles.chips}>
          {trayChips(listed).map(({ group, count: size }) => {
            const key = group ?? '';
            const on = filter.groups.includes(key);
            const words = t('seating.groupCount', {
              group: group ?? t('seating.noGroup'),
              n: listed
                .filter((party) => groupOf(party) === group)
                .reduce((sum, party) => sum + peopleInParty(party), 0),
            });

            return (
              <Pressable
                key={key}
                onPress={() =>
                  onFilter({
                    ...filter,
                    groups: on
                      ? filter.groups.filter((one) => one !== key)
                      : [...filter.groups, key],
                  })
                }
                style={[styles.chip, on && styles.chipOn]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={words}
                testID={`seating.group.${size}.${key}`}
              >
                <Text size={13} weight="semibold" accessible={false}>
                  {on ? `✓ ${words}` : words}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {shown.length === 0 ? (
        <View>
          <Text size={15} weight="semibold">
            {t('seating.noMatch')}
          </Text>
          <TextAction
            label={t('seating.clearSearch')}
            onPress={() => onFilter({ ...filter, search: '', groups: [] })}
            testID="seating.clearSearch"
          />
        </View>
      ) : (
        <RowList
          items={shown.map((party) => {
            const reply =
              party.lead.reply === 'maybe'
                ? t('seating.notSureYet')
                : party.lead.reply === 'noReply'
                  ? t('seating.noReply')
                  : null;
            const line = [groupOf(party) ?? t('seating.noGroup'), reply]
              .filter(Boolean)
              .join(' · ');
            const on = picked === party.lead.id;
            const people = [party.lead, ...party.companions];
            const showRequests =
              fixed && on && !readOnly && people.some((guest) => guest.accessRequest);

            return {
              key: party.lead.id,
              inset: tokens.sizeAvatar + tokens.spaceLg,
              selected: on,
              row: (
                <>
                  <Row
                    ref={showRequests ? pickedRow : undefined}
                    title={title(party)}
                    line={line}
                    lead={
                      <Avatar
                        initials={initialsOf(seatingName(t, party.lead))}
                        side={tokens.sizeAvatar}
                      />
                    }
                    selected={on}
                    pad={8}
                    {...(readOnly
                      ? { accessibilityLabel: `${title(party)}, ${line}` }
                      : { onPress: () => onPick(on ? null : party.lead.id) })}
                    testID={`seating.party.${party.lead.id}`}
                  />
                  {showRequests && (
                    <View ref={requests} collapsable={false}>
                      <AccessRequests plan={plan} people={people} style={styles.asked} />
                    </View>
                  )}
                </>
              ),
            };
          })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  asked: { paddingStart: 48, paddingTop: tokens.spaceXs, paddingBottom: tokens.spaceLg },
  grow: { flex: 1, minWidth: 0 },
  gap: { gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  small: { lineHeight: 13 * 1.4 },
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  foldHead: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  foldMark: { transform: [{ rotate: '-90deg' }] },
  switchRow: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  chip: {
    minHeight: tokens.sizeHitPhonePrimary,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  chipOn: { backgroundColor: tokens.colorAccentTint },
});
