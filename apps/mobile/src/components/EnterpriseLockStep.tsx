import {
  type EnterpriseAsk,
  type LockedPage,
  enterpriseAskPress,
  lockStepOf,
  roleHolds,
} from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph, type GlyphName } from './Glyph.tsx';
import { ReadOut } from './ReadOut.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';

/** The foot of a locked Enterprise card (sc-72241): the line for whoever can change the plan, which the app does not sell, and Ask an owner for anyone else who can open the page. */
export function EnterpriseLockStep({ page, testID }: { page: LockedPage; testID: string }) {
  const { t } = useTranslation();
  const { organisation } = useSignedIn();

  if (organisation == null) return null;

  const step = lockStepOf(
    {
      billing: roleHolds(organisation, 'billing.manage'),
      manages: roleHolds(organisation, 'organisation.manage'),
    },
    'app',
  );

  if (step === 'appLine')
    return (
      <Text
        size={15}
        weight="semibold"
        style={[styles.end, styles.white]}
        testID={`${testID}.line`}
      >
        {t('limitReached.inApp')}
      </Text>
    );
  if (step === 'ask')
    return <AskStep organisationId={organisation.id} page={page} testID={testID} />;

  return null;
}

function AskStep({
  organisationId,
  page,
  testID,
}: {
  organisationId: string;
  page: LockedPage;
  testID: string;
}) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<EnterpriseAsk>({ now: 'ready' });
  const [pressAsk] = useState(() => enterpriseAskPress(setAsk));
  const told = useRef<ViewInstance>(null);
  const sending = ask.now === 'sending';
  const answered = ask.now === 'sent' || ask.now === 'asked';

  useEffect(() => {
    if (!answered) return undefined;
    // After the button goes, so the focus lands on the line in its place.
    const later = setTimeout(() => moveScreenReaderFocus(told.current), 350);

    return () => clearTimeout(later);
  }, [answered]);

  const press = () =>
    pressAsk(organisationId, page, (...asked) => api.askOwnersAboutEnterprise(...asked));
  const label = t('limitReached.askOwner');

  return (
    <View style={[styles.end, styles.ask]}>
      {!answered && (
        <Pressable
          onPress={sending ? undefined : press}
          style={({ pressed }) => [styles.button, pressed && !sending && styles.down]}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: sending, busy: sending }}
          testID={`${testID}.ask`}
        >
          <Text size={15} weight="semibold" accessible={false} style={styles.accent}>
            {label}
          </Text>
        </Pressable>
      )}
      {ask.now === 'notSent' && (
        <Said
          words={t('limitReached.askNotSent')}
          glyph="alert"
          ink={tokens.colorBroken}
          broken
          testID={`${testID}.notSent`}
        />
      )}
      {ask.now === 'asked' && (
        <View
          ref={told}
          style={styles.told}
          accessible
          accessibilityLabel={t('enterpriseLock.asked', { count: ask.owners })}
        >
          <Said
            words={t('enterpriseLock.asked', { count: ask.owners })}
            glyph="info"
            ink={tokens.colorInkSecondary}
            testID={`${testID}.asked`}
          />
        </View>
      )}
      {ask.now === 'sent' && (
        <View
          ref={told}
          style={styles.told}
          accessible
          accessibilityLabel={t('limitReached.askSent', { count: ask.owners })}
        >
          <Said
            words={t('limitReached.askSent', { count: ask.owners })}
            glyph="tick"
            ink={tokens.colorAccentText}
            status
            testID={`${testID}.sent`}
          />
        </View>
      )}
    </View>
  );
}

function Said({
  words,
  glyph,
  ink,
  broken = false,
  status = false,
  testID,
}: {
  words: string;
  glyph: GlyphName;
  ink: string;
  broken?: boolean;
  status?: boolean;
  testID: string;
}) {
  return (
    <ReadOut
      words={words}
      interrupts={!status}
      accessibilityRole={status ? undefined : 'alert'}
      style={styles.said}
      testID={testID}
    >
      <View style={styles.mark}>
        <Glyph name={glyph} size={16} ink={ink} weight={2.4} />
      </View>
      <Text
        size={14.5}
        weight="semibold"
        accessible={false}
        style={[styles.grow, broken ? styles.broken : styles.ink]}
      >
        {words}
      </Text>
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  end: { marginTop: 'auto' },
  white: { color: tokens.colorInkOnDark },
  ask: { alignSelf: 'stretch', alignItems: 'flex-start', gap: tokens.spaceMd },
  button: {
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: tokens.sizeHit / 2,
    backgroundColor: tokens.colorCard,
  },
  down: { opacity: tokens.opacityPressed },
  told: { alignSelf: 'stretch' },
  accent: { color: tokens.colorAccentText },
  said: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: 14,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
  },
  mark: { paddingTop: 2 },
  grow: { flex: 1, minWidth: 0, lineHeight: 14.5 * 1.4 },
  ink: { color: tokens.colorInk },
  broken: { color: tokens.colorBrokenText },
});
