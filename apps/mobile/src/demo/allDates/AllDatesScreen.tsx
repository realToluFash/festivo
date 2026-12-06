import {
  type MarkedMilestone,
  type MilestoneOwner,
  markedMilestones,
  milestoneMoment,
} from '@soirely/domain';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { NameOrBack } from '../../components/SettingsParts.tsx';
import { Arrived } from '../../components/Skeleton.tsx';
import { Text } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { cardFrame } from '../../components/cardFrame.ts';
import { dateLocale } from '../../i18n/index.ts';
import { SMALL_LINE, TITLE_LINE } from '../../layout/textSize.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { BellRow, EventFrame } from '../events/EventFrame.tsx';
import { clockOf, eventStateOf, shownEvent } from '../events/EventsModel.ts';
import { type AreaKey, DINER } from '../events/EventsSample.ts';
import { EventsShell } from '../events/Route.tsx';
import { NW } from '../night/nightModel.ts';

const OWNER_WORD: Record<MilestoneOwner, string> = {
  event: 'timeline.owner_event',
  you: 'timeline.owner_you',
  automatic: 'timeline.owner_automatic',
};

const OWNER_KEY: Record<MilestoneOwner, string> = {
  event: 'timeline.key_event',
  you: 'timeline.key_you',
  automatic: 'timeline.key_automatic',
};

const OWNER_SHAPE: Record<MilestoneOwner, string> = { event: '▦', you: '●', automatic: '→' };

const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no' } as const;

/** /demo/all-dates: Overview's All dates on the Diner sample, pushed inside the event's frame with the night's top (sc-129079); ?state= is the event page's, for its clock. */
export function AllDatesRoute() {
  const params = useLocalSearchParams<{ state?: string }>();

  return (
    <EventsShell>
      <AllDatesBody key={params.state ?? ''} state={params.state} />
    </EventsShell>
  );
}

function AllDatesBody({ state }: { state: string | undefined }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const [more, setMore] = useState(false);
  const now = clockOf(eventStateOf(state));
  const shown = shownEvent(DINER, now);
  const rows = markedMilestones(shown.milestones ?? [], now, shown.status === 'ended');
  const phone = kind === 'phone';
  const bottom = phone
    ? Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg) + PHONE_TAB_BAR + tokens.space4xl
    : insets.bottom + tokens.space4xl;
  const toArea = (area: AreaKey) => {
    if (area === 'overview') goBack();
    else
      router.push(
        state == null
          ? `/demo/events/${DINER.id}?area=${area}`
          : `/demo/events/${DINER.id}?state=${state}&area=${area}`,
      );
  };

  return (
    <EventFrame
      event={shown}
      now={now}
      area="overview"
      onArea={toArea}
      more={more}
      onMore={setMore}
      fill
      phoneBack={{ label: NW.backToEvent, onPress: goBack, plain: true }}
    >
      <ScrollView
        style={styles.grow}
        contentContainerStyle={[
          styles.body,
          phone
            ? styles.bodyPhone
            : kind === 'tabletPortrait'
              ? styles.bodyUpright
              : styles.bodyTablet,
          { paddingBottom: bottom },
        ]}
      >
        {!phone && (
          <NameOrBack
            place={null}
            plain={NW.backToEvent}
            onPress={goBack}
            testID="timeline.allDates.back"
          />
        )}
        <View style={phone && styles.topPhone}>
          <BellRow>
            <Text size={28} weight="bold" accessibilityRole="header">
              {t('timeline.allDates')}
            </Text>
          </BellRow>
        </View>
        <View style={cardFrame(kind)} testID="timeline.allDates.page">
          <Arrived style={styles.allDates}>
            <Text size={tokens.typeBodyPhone.size} muted>
              {t('timeline.intro', { timeZone: DINER.timeZone })}
            </Text>
            <View>
              {rows.map((marked, index) => (
                <Row
                  key={index}
                  marked={marked}
                  timeZone={DINER.timeZone}
                  now={now}
                  first={index === 0}
                />
              ))}
            </View>
            <View style={styles.key}>
              {(['event', 'you', 'automatic'] as const).map((owner) => (
                <View key={owner} style={styles.keyEntry}>
                  <OwnerPill owner={owner} />
                  <Text size={tokens.typeSmall.size} muted>
                    {t(OWNER_KEY[owner])}
                  </Text>
                </View>
              ))}
            </View>
          </Arrived>
        </View>
      </ScrollView>
    </EventFrame>
  );
}

function Row({
  marked,
  timeZone,
  now,
  first,
}: {
  marked: MarkedMilestone;
  timeZone: string;
  now: Date;
  first: boolean;
}) {
  const { t } = useTranslation();
  const { milestone, standing, nextUp } = marked;
  const passed = standing === 'passed';

  return (
    <View style={[styles.row, !first && styles.rowDivider]} testID="timeline.row">
      <Text size={tokens.typeSmall.size} muted style={[styles.smallLine, passed && styles.passed]}>
        {milestoneMoment(milestone.at, timeZone, now, dateLocale())}
      </Text>
      <Text
        size={tokens.typeRowTitle.size}
        weight="semibold"
        style={[styles.titleLine, passed && styles.passed]}
      >
        {milestone.title}
      </Text>
      <View style={styles.marks}>
        <OwnerPill owner={milestone.owner} />
        {passed && (
          <Pill tone="quiet" shape={tokens.marks.done.glyph} word={t('timeline.passed')} />
        )}
        {standing === 'overdue' && <Pill tone="broken" shape="⚠" word={t('timeline.overdue')} />}
        {nextUp && <Pill tone="accent" shape={null} word={t('timeline.nextUp')} />}
      </View>
      {milestone.note != null && (
        <Text
          size={tokens.typeSmall.size}
          muted
          style={[styles.smallLine, passed && styles.passed]}
        >
          {milestone.note}
        </Text>
      )}
    </View>
  );
}

function OwnerPill({ owner }: { owner: MilestoneOwner }) {
  const { t } = useTranslation();

  return (
    <Pill
      tone={owner === 'you' ? 'attention' : 'quiet'}
      shape={OWNER_SHAPE[owner]}
      word={t(OWNER_WORD[owner])}
    />
  );
}

type PillTone = 'quiet' | 'accent' | 'attention' | 'broken';

function Pill({ tone, shape, word }: { tone: PillTone; shape: string | null; word: string }) {
  return (
    <View style={[styles.pill, PILL[tone].fill]}>
      {shape != null && (
        <Text size={tokens.typeSmall.size} style={[styles.smallLine, PILL[tone].ink]} {...HIDDEN}>
          {shape}
        </Text>
      )}
      <Text
        size={tokens.typeSmall.size}
        weight="semibold"
        style={[styles.smallLine, PILL[tone].ink]}
      >
        {word}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { gap: tokens.spaceLg },
  bodyPhone: { paddingHorizontal: tokens.spaceLg },
  bodyTablet: { paddingHorizontal: tokens.space3xl },
  bodyUpright: { paddingHorizontal: tokens.space5xl },
  topPhone: { paddingHorizontal: tokens.spaceSm },
  allDates: { gap: tokens.spaceLg },
  row: { gap: tokens.spaceXxs, paddingVertical: tokens.spaceMd },
  rowDivider: { borderTopWidth: 1, borderTopColor: tokens.colorInsetBorder },
  smallLine: { lineHeight: SMALL_LINE },
  titleLine: { lineHeight: TITLE_LINE },
  passed: { color: tokens.colorInkTertiary },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.radiusPill,
  },
  key: { gap: tokens.spaceSm },
  keyEntry: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
});

const PILL = {
  quiet: StyleSheet.create({
    fill: { backgroundColor: tokens.colorInset },
    ink: { color: tokens.colorInkSecondary },
  }),
  accent: StyleSheet.create({
    fill: { backgroundColor: tokens.colorAccentTint },
    ink: { color: tokens.colorAccentText },
  }),
  attention: StyleSheet.create({
    fill: { backgroundColor: tokens.colorAttentionTint },
    ink: { color: tokens.colorAttentionText },
  }),
  broken: StyleSheet.create({
    fill: { backgroundColor: tokens.colorBrokenTint },
    ink: { color: tokens.colorBrokenText },
  }),
};
