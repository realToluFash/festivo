import type { PlanWay } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { tokens } from '../theme/tokens.ts';
import { ReadOutAlertLine } from './AlertLine.tsx';
import { DoneLine } from './FormLayers.tsx';
import { Pill } from './SettingsParts.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';

export type OwnerAsk =
  { now: 'ready' | 'sending' | 'notSent'; owners?: never } | { now: 'sent'; owners: number };

/** One refusal's ask (sc-100169), held where the refusal is, so two places showing it send once between them. */
export function useOwnerAsk(
  planWay: Pick<PlanWay, 'organisationId' | 'limit'> | null,
  eventId: string | undefined,
): { ask: OwnerAsk; press: () => void } {
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  // State lags a render behind a second press; this does not.
  const underWay = useRef(false);

  const press = () => {
    if (planWay == null || underWay.current || ask.now === 'sent') return;
    underWay.current = true;
    setAsk({ now: 'sending' });
    api
      .askOwners(
        planWay.organisationId,
        planWay.limit,
        planWay.limit === 'guests_per_event' ? eventId : undefined,
      )
      .then(
        (owners) => setAsk(owners > 0 ? { now: 'sent', owners } : { now: 'notSent' }),
        () => setAsk({ now: 'notSent' }),
      )
      .finally(() => {
        underWay.current = false;
      });
  };

  return { ask, press };
}

/** Ask an owner in its four states, as the demo draws it: sent replaces the button, Not sent keeps it. */
export function AskOwner({
  ask,
  onPress,
  testID,
}: {
  ask: OwnerAsk;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const said = useRef<ViewInstance>(null);

  useEffect(() => {
    if (ask.now === 'sent') moveScreenReaderFocus(said.current);
  }, [ask.now]);

  if (ask.now === 'sent')
    return (
      <View ref={said} accessible testID={`${testID}.sent`}>
        <DoneLine
          text={t('limitReached.askSent', { count: ask.owners })}
          size={14.5}
          reads={false}
        />
      </View>
    );

  return (
    <View style={styles.ask}>
      <Pill
        label={t('limitReached.askOwner')}
        kind="secondary"
        height={tokens.sizeHitPhonePrimary}
        busy={ask.now === 'sending'}
        onPress={onPress}
        testID={testID}
      />
      {ask.now === 'notSent' && (
        <ReadOutAlertLine text={t('limitReached.askNotSent')} small testID={`${testID}.notSent`} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ ask: { gap: 6 } });
