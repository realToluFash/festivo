import { ApiUnreachableError } from '@soirely/api-client';
import { connection } from '@soirely/domain';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../src/api.ts';
import { PrimaryButton } from '../src/components/Buttons.tsx';
import { LanguageChoice } from '../src/components/LanguageChoice.tsx';
import { useSendingWords } from '../src/components/ReadOut.tsx';
import { OnBrand, WelcomeBrand, WelcomeFrame } from '../src/components/Welcome.tsx';
import { useLayout } from '../src/layout/useLayout.ts';
import { tokens } from '../src/theme/tokens.ts';
import { holdsSession } from '../src/tokens.ts';
import { type Retry, carryOn, retry } from '../src/unreachable.ts';

/** No connection, said on the brand; a held session is kept, and the app tries again once the connection is back (sc-29076). */
export default function Unreachable() {
  const { t } = useTranslation();
  const { link, to } = useLocalSearchParams<{ link?: string; to?: string }>();
  const { kind } = useLayout();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [retrying, setRetrying] = useState(false);
  const sendingSaid = useSendingWords(retrying ? t('session.retrying') : undefined);
  const tries = useRef<Retry | null>(null);

  useEffect(() => {
    let live = true;

    void holdsSession().then((held) => {
      if (live) setSignedIn(held);
    });

    return () => {
      live = false;
    };
  }, []);

  // Only whether Soirely answers: the screen it carries on to asks everything else, as on a first answer.
  useEffect(() => {
    const ask = (signal: AbortSignal) =>
      api.health(signal).catch((error: unknown) => {
        if (error instanceof ApiUnreachableError || signal.aborted) throw error;
      });
    let live = true;
    const current = retry(ask, {
      trying: setRetrying,
      answered: () =>
        void sendingSaid().then(() => {
          if (live) router.replace(carryOn(link, to));
        }),
    });
    tries.current = current;
    const unsubscribe = connection.subscribe((change) => {
      if (change === 'deviceBack') current.deviceBack();
    });

    return () => {
      live = false;
      unsubscribe();
      current.stop();
      if (tries.current === current) tries.current = null;
    };
  }, [link, to, sendingSaid]);

  const renderWithTrigger = (trigger?: ReactNode) => (
    <WelcomeFrame
      top={trigger}
      brand={
        <>
          <WelcomeBrand />
          {signedIn != null && (
            <OnBrand
              title={t('session.unreachableTitle')}
              body={t(signedIn ? 'session.unreachableBody' : 'session.unreachableBodySignedOut')}
              size={
                kind === 'phone' ? tokens.typeCoverTitle.size : tokens.typeCoverTitleTablet.size
              }
            />
          )}
        </>
      }
      choices={
        <PrimaryButton
          label={t('status.retry')}
          busyLabel={t('session.retrying')}
          onPress={() => tries.current?.tap()}
          busy={retrying}
          testID="unreachable.retry"
        />
      }
    />
  );

  return (
    <LanguageChoice
      renderWithTrigger={(trigger) => renderWithTrigger(signedIn === false ? trigger : undefined)}
    />
  );
}
