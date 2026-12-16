import { type Account, type Membership, primaryEmailAddress } from '@soirely/api-client';
import { roleName } from '@soirely/domain';
import { Redirect, router } from 'expo-router';
import { type Ref, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { DESTINATION_HREF } from '../kit/appNav.ts';
import { eventHref } from '../kit/eventNav.ts';
import { outsideLanding } from '../kit/outsideEvent.ts';
import { stepOpeners } from '../kit/stepOpeners.ts';
import { type LayoutKind, useLayout } from '../layout/useLayout.ts';
import { NOT_OFFLINE, type ScreenOffline } from '../offline.ts';
import { useSignedIn } from '../signedIn.ts';
import { useTappedSwitch } from '../tappedSwitch.ts';
import { tokens } from '../theme/tokens.ts';
import { AnswerHeading } from './AnswerHeading.tsx';
import { AppFrame, FrameBodySwitched, useOpenSwitcher } from './AppFrame.tsx';
import { bodyEdges } from './bodyEdges.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import type { SightScroll } from './intoView.ts';
import { LinkedNotice } from './LinkedNotice.tsx';
import { NoOrganisation } from './NoOrganisation.tsx';
import { homeShown } from './landedScreen.ts';
import { Screen, useFocusOnAnswer } from './Screen.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { screenReaderNow } from './screenReaderNow.ts';
import { NOTICE_PLACES, type NoticePlace, SignInRulesNotices } from './SignInRulesNotices.tsx';
import { cardFrame } from './cardFrame.ts';
import { Text, type TextHandle } from './Text.tsx';
import { focusBeforeNoticeCloses } from './todayNoticeFocus.ts';
import { TodayLanding } from './TodayLanding.tsx';

/** The signed-in home, `AppSettings-*` state `home`: where the app opens once somebody is in. */
export function Home() {
  const { t } = useTranslation();
  const signedIn = useSignedIn();
  const { account, organisation } = signedIn;
  const today = account != null && organisation != null ? { account, organisation } : null;
  const [offline, setOffline] = useState<ScreenOffline>(NOT_OFFLINE);
  const landing = outsideLanding(signedIn);
  // An account in no organisation stands alone, under no title, bell or tab bar, as its demo draws it (sc-75471).
  const alone = account != null && organisation == null && signedIn.pausedIn == null;

  useEffect(homeShown, []);

  // An account in no organisation that holds an event from outside has no home of its own: it lands inside the event (sc-71).
  if (landing != null) return <Redirect href={eventHref(landing.id)} />;

  return (
    <AppFrame
      current="home"
      title={t('frame.home')}
      bodyTakesSwitch
      ownChrome={today != null || alone}
      offline={offline.stale}
    >
      {alone ? (
        <AloneBody />
      ) : today == null ? (
        <HomeBody />
      ) : (
        <TodayBody key={today.organisation.id} {...today} onOffline={setOffline} />
      )}
    </AppFrame>
  );
}

function TodayBody({
  account,
  organisation,
  onOffline,
}: {
  account: Account;
  organisation: Membership;
  onOffline: (offline: ScreenOffline) => void;
}) {
  const { place, giveHeading, onClosed, targetAfter } = useNextAfterClosed<ScreenReaderTarget>();
  const { kind } = useLayout();
  const noticeScroll = useRef<SightScroll | null>(null);
  const stopClosing = useRef<(() => void) | null>(null);

  useEffect(() => () => stopClosing.current?.(), []);

  const closeSignInNotice = (at: NoticePlace, dismiss: () => void) => {
    if (stopClosing.current != null) return;
    const closed = (focused: boolean) => {
      stopClosing.current = null;
      dismiss();
      if (!focused) onClosed(at);
    };
    const scroll = noticeScroll.current;
    const target = targetAfter(at);
    if (
      Platform.OS !== 'android' ||
      kind !== 'phone' ||
      screenReaderNow() === false ||
      scroll == null ||
      target == null
    ) {
      closed(false);
      return;
    }

    stopClosing.current = focusBeforeNoticeCloses(scroll, target, closed);
  };
  const below = (
    <>
      <LinkedNotice wordsRef={place('linked')} onDismissed={() => onClosed('linked')} />
      <SignInRulesNotices
        key={organisation.id}
        organisation={organisation}
        place={place}
        closeNotice={closeSignInNotice}
      />
    </>
  );

  return (
    <TodayLanding
      account={account}
      organisation={organisation}
      onOffline={onOffline}
      firstHeading={giveHeading}
      noticeScroll={noticeScroll}
      notices={
        <>
          <FrameBodySwitched />
          {/* Landscape's page spaces each notice itself, so an empty wrapper there would add a gap of its own (sc-46032). */}
          {kind === 'tabletLandscape' ? below : <View style={styles.notices}>{below}</View>}
        </>
      }
    />
  );
}

function AloneBody() {
  const { place, heading, onClosed } = useNextAfterClosed();

  return (
    <NoOrganisation
      titleRef={heading}
      notices={<LinkedNotice wordsRef={place('linked')} onDismissed={() => onClosed('linked')} />}
    />
  );
}

function HomeBody() {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const { account, organisation } = useSignedIn();
  const openSwitcher = useOpenSwitcher();
  const switchButton = useRef<ViewInstance>(null);
  const { place, heading, onClosed } = useNextAfterClosed();

  return (
    <Screen edges={bodyEdges(kind)} contentStyle={CONTENT[kind]}>
      <LinkedNotice wordsRef={place('linked')} onDismissed={() => onClosed('linked')} />
      {organisation != null && (
        <SignInRulesNotices
          key={organisation.id}
          organisation={organisation}
          place={place}
          closeNotice={(at, dismiss) => {
            dismiss();
            onClosed(at);
          }}
        />
      )}
      {account != null && organisation != null && (
        <View style={cardFrame(kind)}>
          <SignedInHeading organisation={organisation} headingRef={heading} />
          <View style={styles.lines}>
            <Text size={tokens.typeBodyPhone.size}>
              {t('switcher.yourRole', { role: roleName(t, organisation.role) })}
            </Text>
            <Text size={tokens.typeBodyPhone.size} muted>
              {t('settings.signedInAs', { email: primaryEmailAddress(account) ?? '' })}
            </Text>
          </View>
          <View style={styles.actions}>
            <PrimaryButton
              label={t('home.openSettings')}
              onPress={() => router.navigate(DESTINATION_HREF.settings)}
              paired
              grow={kind === 'phone'}
              testID="home.openSettings"
            />
            {openSwitcher != null && (
              <SecondaryButton
                label={t('home.switchOrganisation')}
                onPress={() => openSwitcher(switchButton)}
                ref={switchButton}
                paired
                grow={kind === 'phone'}
                testID="home.switchOrganisation"
              />
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}

/** A notice closed with its own button hands focus to the next notice under it, or to the heading when none is left (sc-11173). */
function useNextAfterClosed<Heading extends ScreenReaderTarget = TextHandle>() {
  const [places] = useState(() => stepOpeners<ViewInstance>());
  const heading = useRef<Heading>(null);
  const [last, setLast] = useState<{ at: NoticePlace } | null>(null);
  const targetAfter = useCallback(
    (closed: NoticePlace) => {
      const after = NOTICE_PLACES.slice(NOTICE_PLACES.indexOf(closed) + 1);
      const notice = after.map((at) => places.target(at, null)).find((view) => view != null);

      return notice ?? heading.current;
    },
    [places],
  );
  const next = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return last == null ? heading.current : targetAfter(last.at);
      },
    }),
    [last, targetAfter],
  );
  useFocusOnAnswer(last ?? undefined, next);
  const giveHeading = useCallback((view: Heading | null) => {
    heading.current = view;
  }, []);

  return {
    heading,
    giveHeading,
    targetAfter,
    place: (at: NoticePlace): Ref<ViewInstance> => places.ref(at),
    onClosed: (at: NoticePlace) => setLast({ at }),
  };
}

function SignedInHeading({
  organisation,
  headingRef,
}: {
  organisation: Membership;
  headingRef: RefObject<TextHandle | null>;
}) {
  const { t } = useTranslation();

  return (
    <AnswerHeading
      ref={headingRef}
      size={tokens.typeTitleDialog.size}
      weight="bold"
      answer={useTappedSwitch()}
    >
      {t('home.signedInTo', { name: organisation.name })}
    </AnswerHeading>
  );
}

const styles = StyleSheet.create({
  phone: {
    gap: tokens.spaceXl,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
  },
  portrait: {
    gap: tokens.spaceXxl,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.space4xl,
    paddingBottom: tokens.space6xl,
  },
  landscape: {
    gap: tokens.spaceXxl,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.space5xl,
    paddingBottom: tokens.space6xl,
  },
  lines: { gap: tokens.spaceXxs },
  notices: { gap: tokens.spaceMd },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
});

const CONTENT: Record<LayoutKind, object> = {
  phone: styles.phone,
  tabletPortrait: styles.portrait,
  tabletLandscape: styles.landscape,
};
