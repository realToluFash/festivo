import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AskLayer } from '../../components/AskLayer.tsx';
import { NavAction, Progress, WalkButton } from '../../components/CreateWalkParts.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { type Look, ReadyStep, WideCard } from '../../components/CreateWalkSteps.tsx';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import {
  type Currencies,
  type Naming,
  STEPS,
  type Walk,
  type WalkAnswer,
  answered,
} from '../../kit/createWalk.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { TermsLine } from './TermsLine.tsx';
import { TermsRefused } from './TermsRefused.tsx';
import { type TermsAsk, type TermsMode, termsAskOf, termsPressed, termsRefusal } from './terms.ts';

const PANEL = 760;
const LINE_ID = 'createWalk.terms';

/** Step 3 of the walk as the product draws it, with sc-150522's line over Create organisation: full screen on the phone, one panel over a scrim on the iPad. The product's window has no place for the line yet, so the demo draws this step alone; Back, Cancel and Android's Back close it, except while creating; with `asksDiscard`, Cancel asks first. A press refused for the Terms (sc-158263) leaves step 3 as it was, its words over the line. */
export function TermsReadyWindow({
  walk: opened,
  terms,
  email,
  currencies,
  statusBar,
  create,
  onClose,
  onCreated,
  onBack = onClose,
  asksDiscard = false,
}: {
  walk: Walk;
  terms: TermsMode;
  email: string;
  currencies: Currencies | null;
  /** What the page under it sets on a phone, put back as this closes. */
  statusBar: 'light' | 'dark';
  create: (walk: Walk) => Promise<WalkAnswer<Walk>>;
  onClose: () => void;
  onCreated: (made: Walk) => void;
  /** Where Back goes; sc-150522's demo closes the walk, sc-150613's goes back to its own step 2. */
  onBack?: () => void;
  /** Cancel asks "Discard" first, as the product's walk does; sc-150613's step 3 is one walk with its steps 1 and 2. */
  asksDiscard?: boolean;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const language = currentLocale();
  const naming = useMemo<Naming>(() => ({ locale: language, currencies }), [language, currencies]);
  const look = useMemo<Look>(() => ({ phone, large: false, sideways: false }), [phone]);
  const [walk, setWalk] = useState(opened);
  const [answer, setAnswer] = useState<object | undefined>(undefined);
  const [scrolled, setScrolled] = useState(false);
  const [asking, setAsking] = useState(false);
  const live = useRef(true);
  const question = useRef<TextHandle>(null);
  const creating = walk.sent === 'creating';
  const [accepting, setAccepting] = useState(() => termsAskOf(terms));
  const [refused, setRefused] = useState<object | undefined>(undefined);
  const shown = accepting.line;
  const stepWords = t('steps.stepOf', { step: 3, steps: STEPS });

  const sent = useRef({ create, onCreated });

  useEffect(() => {
    sent.current = { create, onCreated };
  });

  const send = useRef((from: Walk, refusal: TermsAsk | null): void => {
    void sent.current.create(from).then((said) => {
      if (!live.current) return;
      if (refusal != null) {
        setWalk({ ...from, sent: 'idle' });
        setAccepting(refusal);
        setRefused({});
        return;
      }
      if (said.kind === 'created') {
        sent.current.onCreated(said.made);
        return;
      }

      setWalk(answered(from, said));
      setAnswer({});
    });
  });

  function createIt(): void {
    if (creating) return;

    const from: Walk = { ...walk, sent: 'creating' };
    setWalk(from);
    setAccepting(termsPressed(accepting));
    send.current(from, termsRefusal(accepting));
  }

  const first = useRef({ walk: opened, terms });

  useEffect(() => {
    live.current = true;
    const { walk: opening, terms: mode } = first.current;
    if (opening.sent === 'creating') send.current(opening, termsRefusal(termsAskOf(mode)));

    return () => {
      live.current = false;
    };
  }, []);

  function cancel(): void {
    if (asksDiscard) setAsking(true);
    else onClose();
  }

  useSystemBack(true, () => {
    if (asking) setAsking(false);
    else if (!creating) onBack();
  });

  // Today's focus effect turns the bar light on coming back from Terms; this one runs after it. Putting statusBar back on blur would turn the Terms page light.
  useFocusEffect(
    useCallback(() => {
      if (phone) setStatusBarStyle('dark');
    }, [phone]),
  );

  useEffect(() => {
    if (!phone) return undefined;

    return () => setStatusBarStyle(statusBar);
  }, [phone, statusBar]);

  useEffect(() => {
    const wait = setTimeout(() => moveScreenReaderFocus(question.current), SETTLED_MS);

    return () => clearTimeout(wait);
  }, []);

  const step = (
    <ReadyStep
      walk={walk}
      question={question}
      look={look}
      naming={naming}
      stepWords={stepWords}
      answer={answer}
      onScrolled={setScrolled}
      email={email}
      locale={dateLocale()}
      card={null}
    />
  );
  const told = accepting.told;
  const line = shown && <TermsLine name={walk.name} testID={LINE_ID} />;
  const primary = (
    <WalkButton
      label={creating ? t('createOrganisation.creating') : t('createOrganisation.create')}
      busy={creating}
      reduced={reduced}
      height={phone ? tokens.sizeHitPhoneHero : tokens.sizeHitPhonePrimary}
      size={phone ? 16 : 15}
      full={phone}
      onPress={createIt}
      testID="createWalk.primary"
    />
  );
  const cancelAction = (
    <NavAction label={t('createOrganisation.cancel')} onPress={cancel} testID="createWalk.cancel" />
  );
  const behind = asking ? ('no-hide-descendants' as const) : ('auto' as const);
  const ask = asking && (
    <AskLayer
      title={t('createOrganisation.discardTitle')}
      line={t('createOrganisation.discardBody')}
      keep={{ label: t('eventEdit.keepEditing'), testID: 'createWalk.keep' }}
      confirm={{
        label: t('createOrganisation.discard'),
        removes: true,
        testID: 'createWalk.discard',
      }}
      onKeep={() => setAsking(false)}
      onConfirm={onClose}
      width={phone ? 340 : 400}
      testID="createWalk.ask"
    />
  );

  if (phone)
    return (
      <View style={StyleSheet.absoluteFill}>
        <View
          style={[StyleSheet.absoluteFill, styles.screen]}
          accessibilityViewIsModal
          importantForAccessibility={behind}
          testID="createWalk"
        >
          <View
            style={[
              styles.nav,
              { paddingTop: insets.top, minHeight: insets.top + tokens.sizeHit + tokens.spaceSm },
              scrolled && styles.navRuled,
            ]}
          >
            <View style={styles.navSide}>
              {!creating && (
                <NavAction label={t('steps.back')} back onPress={onBack} testID="createWalk.back" />
              )}
            </View>
            <Progress step={3} words={stepWords} align="center" duration={240} reduced={reduced} />
            <View style={[styles.navSide, styles.navEnd]}>{!creating && cancelAction}</View>
          </View>
          <View style={styles.fill}>{step}</View>
          <View
            style={[
              styles.foot,
              shown && styles.footRuled,
              { paddingBottom: insets.bottom + tokens.spaceSm },
            ]}
          >
            {told && <TermsRefused answer={refused} gap="sm" />}
            {line}
            {primary}
          </View>
        </View>
        {ask}
      </View>
    );

  return (
    <View style={StyleSheet.absoluteFill} testID="createWalk">
      <Pressable
        style={[StyleSheet.absoluteFill, styles.scrim]}
        onPress={cancel}
        disabled={creating}
        importantForAccessibility={behind}
        accessibilityRole="button"
        accessibilityLabel={t('createOrganisation.cancel')}
        testID="createWalk.scrim"
      />
      <View
        style={[styles.room, kind === 'tabletLandscape' ? styles.roomSideways : styles.roomUpright]}
        pointerEvents="box-none"
        importantForAccessibility={behind}
      >
        <View
          style={[styles.panel, { width: Math.min(PANEL, width - 2 * tokens.space3xl) }]}
          accessibilityViewIsModal
        >
          <View style={styles.panelClip}>
            <WideCard walk={walk} email={email} naming={naming} />
            <View style={styles.side}>
              <View style={styles.top}>
                <Progress
                  step={3}
                  words={stepWords}
                  align="flex-start"
                  duration={tokens.motionBase}
                  reduced={reduced}
                />
                {!creating && cancelAction}
              </View>
              <View style={styles.shrink}>{step}</View>
              <View style={styles.wideFoot}>
                {told && <TermsRefused answer={refused} />}
                {shown && <TermsLine name={walk.name} testID={LINE_ID} flush />}
                <View style={styles.pair}>
                  {!creating && (
                    <WalkButton
                      label={t('steps.back')}
                      kind="secondary"
                      reduced={reduced}
                      height={tokens.sizeHitPhonePrimary}
                      size={15}
                      full={false}
                      onPress={onBack}
                      testID="createWalk.back"
                    />
                  )}
                  {primary}
                </View>
              </View>
            </View>
          </View>
        </View>
      </View>
      {ask}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  screen: { backgroundColor: tokens.colorCard },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    backgroundColor: tokens.colorCard,
  },
  navRuled: { borderBottomColor: tokens.colorBorder },
  navSide: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  navEnd: { justifyContent: 'flex-end' },
  foot: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
    backgroundColor: tokens.colorCard,
  },
  footRuled: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  scrim: { backgroundColor: tokens.scrimDialog },
  room: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.space3xl,
  },
  roomSideways: { paddingTop: 42, paddingBottom: 32 },
  roomUpright: { paddingTop: 60, paddingBottom: 44 },
  panel: {
    flexShrink: 1,
    minHeight: 400,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.dialog.ios,
    elevation: tokens.elevationNative.dialog.android.elevation,
  },
  panelClip: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: tokens.space3xl,
  },
  side: {
    flex: 1,
    minWidth: 0,
    paddingVertical: tokens.space4xl,
    paddingHorizontal: 32,
    gap: 18,
  },
  top: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wideFoot: { marginTop: 'auto', paddingTop: tokens.spaceXs, gap: tokens.spaceXl },
  pair: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceLg },
});
