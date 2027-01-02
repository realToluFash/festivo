import { ApiError } from '@soirely/api-client';
import { formatTimeOfDay, lockLiftsAt } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PrimaryButton, QuietButton } from '../components/Buttons.tsx';
import { Notice } from '../components/Notice.tsx';
import { useReadOut } from '../components/ReadOut.tsx';
import { AnswerInView } from '../components/Screen.tsx';
import { TurningMark } from '../components/Summary.tsx';
import { Text } from '../components/Text.tsx';
import { dateLocale } from '../i18n/index.ts';
import { tokens } from '../theme/tokens.ts';
import { Heading, Says } from './Lines.tsx';
import { NavBar, StepScreen } from './StepScreen.tsx';

/** What the sheet and the server came to: `closed` for a cancel or a refusal by the sheet, which says nothing. */
export type PasskeyTry = 'passed' | 'closed' | { refusal: unknown };

type Status =
  | { kind: 'sheet' }
  | { kind: 'ready' }
  | { kind: 'checking' }
  | { kind: 'refused'; attempt: object }
  | { kind: 'paused'; time: string; liftsAt: number }
  | { kind: 'failed' };

/** The step after the first factor for a member with a passkey: the system's sheet over a waiting state (sc-86888). */
export function PasskeyStep({
  title,
  intro,
  failedTitle,
  failedBody,
  onUse,
  onCodeInstead,
  onExpired,
  onBack,
}: {
  title: string;
  intro: string;
  failedTitle: string;
  failedBody: string;
  /** Opens the system's sheet and sends what it signed. */
  onUse: () => Promise<PasskeyTry>;
  onCodeInstead: () => void;
  onExpired: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>({ kind: 'sheet' });
  const asked = useRef(false);
  const liftsAt = status.kind === 'paused' ? status.liftsAt : null;
  const busy = status.kind === 'sheet' || status.kind === 'checking';

  async function use(): Promise<void> {
    setStatus({ kind: 'sheet' });
    const tried = await onUse();
    if (tried === 'passed') {
      setStatus({ kind: 'checking' });
      return;
    }
    if (tried === 'closed') {
      setStatus({ kind: 'ready' });
      return;
    }
    const { refusal } = tried;
    if (refusal instanceof ApiError && refusal.is('two_factor_challenge_invalid')) {
      onExpired();
      return;
    }
    if (refusal instanceof ApiError && refusal.is('too_many_attempts')) {
      const lifts = lockLiftsAt(Number(refusal.response?.headers.get('Retry-After')));
      if (lifts != null) {
        setStatus({
          kind: 'paused',
          time: formatTimeOfDay(lifts, dateLocale()),
          liftsAt: lifts.getTime(),
        });
        return;
      }
    }
    setStatus(
      refusal instanceof ApiError && refusal.is('passkey_refused')
        ? { kind: 'refused', attempt: {} }
        : { kind: 'failed' },
    );
  }

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void use();
    // Once, as the step opens: after that the sheet waits for Use a passkey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (liftsAt == null) return;
    const lift = setTimeout(() => setStatus({ kind: 'ready' }), Math.max(0, liftsAt - Date.now()));

    return () => clearTimeout(lift);
  }, [liftsAt]);

  return (
    <StepScreen
      nav={<NavBar left="back" onLeft={onBack} testID="passkey" />}
      foot={
        <>
          <PrimaryButton
            label={
              status.kind === 'paused'
                ? t('twoFactor.tryAgainAt', { time: status.time })
                : t('passkey.use')
            }
            off={busy || status.kind === 'paused'}
            onPress={() => void use()}
            testID="passkey.use"
          />
          <QuietButton
            label={t('passkey.useCode')}
            onPress={onCodeInstead}
            testID="passkey.codeInstead"
          />
        </>
      }
    >
      <Heading title={title} intro={intro} />
      <View style={styles.state}>
        {busy && <Waiting />}
        {status.kind === 'refused' && (
          <Says words={t('passkey.refused')} attempt={status.attempt} />
        )}
        {status.kind === 'paused' && (
          <AnswerInView answer={status}>
            <Notice
              tone="attention"
              mark="!"
              title={t('twoFactor.pausedTitle')}
              body={t('twoFactor.pausedBody', { time: status.time })}
              answer={status}
            />
          </AnswerInView>
        )}
        {status.kind === 'failed' && (
          <AnswerInView answer={status}>
            <Notice
              tone="broken"
              mark={tokens.marks.broken.glyph}
              title={failedTitle}
              body={failedBody}
              answer={status}
            />
          </AnswerInView>
        )}
      </View>
    </StepScreen>
  );
}

function Waiting() {
  const { t } = useTranslation();
  useReadOut(t('passkey.waiting'));

  return (
    <View style={styles.waiting} accessible>
      <TurningMark side={16} />
      <Text size={15} weight="medium" style={styles.secondary}>
        {t('passkey.waiting')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  state: { marginTop: tokens.space3xl, minHeight: 44, gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 44 },
});
