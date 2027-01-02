import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand } from '../../components/Brand.tsx';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Initials } from '../../components/Initials.tsx';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR, TabBar } from '../../components/TodayCover.tsx';
import { SidebarColumn, SidebarPlace, SidebarPlaces } from '../../components/TodaySidebar.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { StageCover } from '../overviewStages/StageCover.tsx';
import { BarWords, Hairline, Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { dayWords, timeWords } from '../overviewStages/overviewStagesRules.ts';
import { type Told, TOLD, staged } from '../overviewStages/overviewStagesSample.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { tabFoot } from '../tabFoot.ts';
import { newDatesWords } from './newDatesWords.ts';

const WHO = 'Kemi Adeyemi';
const TO_SUNDAY = '2026-11-08T15:00:00Z';
const OVERVIEW = 'overview';
const MORE = 'more';
const TABS = [
  [OVERVIEW, 'overview'],
  [MORE, 'dots'],
] as const satisfies readonly (readonly [string, GlyphName])[];

/** The wedding two days before it, as somebody who may only run the floor reads it. */
export function floorTold(): Told {
  const { planning } = TOLD;

  return {
    ...planning,
    now: '2026-11-03T09:41:00Z',
    event: { ...planning.event, endsAt: TO_SUNDAY },
  };
}

export const ACCESS = `Can run the floor · until ${dayWords(TO_SUNDAY.slice(0, 10))}, ${timeWords(TO_SUNDAY, 'Europe/London')}`;

/** The Overview of somebody with no access to Guests, before the event and with no shift on it (D3, D7): who they are and what they may do, and nothing of the guests. */
export function CanRunFloorScreen({ language }: { language: Language }) {
  return (
    <EventsShell uplifted>
      <Page language={language} />
    </EventsShell>
  );
}

function Page({ language }: { language: Language }) {
  const { layout, tell } = useShell();
  const { t } = newDatesWords(language);
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const moreOpener = useRef<ViewInstance>(null);
  const event = useMemo(() => staged(floorTold()), []);
  const phone = layout === 'phone';
  const side = layout === 'landscape';
  const foot = tabFoot(insets.bottom);
  const names = { [OVERVIEW]: t('eventNav.overview'), [MORE]: t('eventNav.more') };
  const signOut = t('redeem.signOut');
  const later = (what: string) => tell(`${what} is not part of this demo.`);
  const fromMore = (what: string) => {
    setMore(false);
    later(what);
  };

  const assistant = (
    <View style={[styles.bar, { paddingHorizontal: phone ? tokens.spaceXxl : tokens.space5xl }]}>
      <Pressable
        onPress={() => later(t('assistant.title'))}
        style={({ pressed }) => [styles.assistant, pressed && styles.pressed]}
        accessibilityRole="button"
        testID="demo.canRunFloor.assistant"
      >
        <Mark name="star" size={18} ink={tokens.colorInk} />
        <BarWords size={14} weight="semibold">
          {t('assistant.title')}
        </BarWords>
      </Pressable>
    </View>
  );
  const page = (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      {assistant}
      {layout === 'portrait' && (
        <AreaStrip
          chosen="overview"
          only={['overview']}
          word={() => names[OVERVIEW]}
          onArea={() => undefined}
          testID="demo.canRunFloor.area"
        />
      )}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: phone ? tokens.spaceXxl : tokens.space5xl,
            paddingBottom: (phone ? foot + PHONE_TAB_BAR : insets.bottom) + tokens.space3xl,
          },
        ]}
        showsVerticalScrollIndicator={false}
        testID="demo.canRunFloor.page"
      >
        <StageCover event={event} layout={layout} access={ACCESS} />
        {!side && (
          <View style={styles.you}>
            <Words size={15} weight="semibold" accessible>
              {t('redeem.signedInAs', { name: WHO })}
            </Words>
            <SignOut words={signOut} onPress={() => later(signOut)} />
          </View>
        )}
      </ScrollView>
      {phone && (
        <TabBar
          tabs={TABS}
          bottom={foot}
          at={OVERVIEW}
          say={(tab) => names[tab]}
          refs={{ [MORE]: moreOpener }}
          onTab={(tab) => setMore(tab === MORE)}
        />
      )}
    </View>
  );

  return (
    <>
      {side ? (
        <View style={styles.beside}>
          <View style={{ paddingTop: insets.top }}>
            <SidebarColumn>
              <View style={styles.logo}>
                <Brand lockup height={24} />
              </View>
              <View style={styles.sideCard} accessible>
                <Words size={14} weight="bold">
                  {event.event.name}
                </Words>
                <Words size={13} ink={tokens.colorInkSecondary} figures>
                  {event.when.split(' · ')[0]}
                </Words>
              </View>
              <SidebarPlaces>
                <SidebarPlace
                  label={names[OVERVIEW]}
                  glyph="overview"
                  on
                  onPress={() => undefined}
                  testID="demo.canRunFloor.side.overview"
                />
              </SidebarPlaces>
              <View style={styles.grow} />
              <Pressable
                ref={moreOpener}
                onPress={() => setMore(true)}
                style={({ pressed }) => [styles.person, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={WHO}
                testID="demo.canRunFloor.side.person"
              >
                <View
                  style={styles.face}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <Initials name={WHO} size={12} weight="bold" />
                </View>
                <Words size={14} weight="semibold" style={styles.grow}>
                  {WHO}
                </Words>
                <Glyph name="updown" size={15} ink={tokens.colorInkSecondary} />
              </Pressable>
            </SidebarColumn>
          </View>
          <View style={styles.grow}>{page}</View>
        </View>
      ) : (
        page
      )}
      <Sheet
        open={more}
        onClose={() => setMore(false)}
        opener={moreOpener}
        scrimLabel={t('switcher.close')}
        headingTakesFocus
        testID="demo.canRunFloor.more"
      >
        <SheetScrollView contentContainerStyle={styles.sheet}>
          <Words size={22} weight="bold" accessible accessibilityRole="header">
            {side ? WHO : names[MORE]}
          </Words>
          <Pressable
            onPress={() => fromMore(t('noOrganisation.account'))}
            style={({ pressed }) => [styles.account, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${t('noOrganisation.account')}. ${WHO}`}
            testID="demo.canRunFloor.more.account"
          >
            <Glyph name="user" size={22} ink={tokens.colorInkSecondary} />
            <View style={styles.grow}>
              <Words size={17}>{t('noOrganisation.account')}</Words>
              <Words size={14} ink={tokens.colorInkSecondary}>
                {WHO}
              </Words>
            </View>
            <Glyph name="chevron" size={18} ink={BOARD.colorChevron} weight={2.2} />
          </Pressable>
          <Hairline />
          <SignOut words={signOut} onPress={() => fromMore(signOut)} />
        </SheetScrollView>
      </Sheet>
    </>
  );
}

function SignOut({ words, onPress }: { words: string; onPress: () => void }) {
  const mark = useMarkSize(18);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
      accessibilityRole="button"
      testID="demo.canRunFloor.signOut"
    >
      <Glyph name="signOut" size={mark} ink={tokens.colorAccent} weight={2.2} />
      <Words size={15} weight="semibold" ink={tokens.colorAccent}>
        {words}
      </Words>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: BOARD.colorPage },
  pressed: { opacity: tokens.opacityPressed },
  beside: { flex: 1, flexDirection: 'row', backgroundColor: tokens.colorNeutralFill },
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  assistant: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  content: { gap: BOARD.gapCards, paddingTop: tokens.spaceXs },
  you: { alignItems: 'flex-start', paddingHorizontal: tokens.spaceXxs },
  signOut: {
    alignSelf: 'flex-start',
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  logo: { height: 30, justifyContent: 'center', paddingHorizontal: tokens.spaceMd },
  sideCard: {
    gap: tokens.spaceHair,
    padding: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorCard,
  },
  person: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceSm,
  },
  face: {
    width: tokens.space5xl,
    height: tokens.space5xl,
    borderRadius: tokens.space5xl / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  sheet: { gap: tokens.spaceSm, padding: tokens.spaceXxl, paddingTop: tokens.space3xl },
  account: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
});
