import { ownerAskPress, type OwnerAsk, type PlanWay } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { AskNotSentLine } from './AskNotSentLine.tsx';
import { tokens } from '../theme/tokens.ts';
import { DoneLine } from './FormLayers.tsx';
import { Pill } from './SettingsParts.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';

/** One refusal's ask (sc-100169), held where the refusal is, so two places showing it send once between them. */
export function useOwnerAsk(
  planWay: Pick<PlanWay, 'organisationId' | 'limit' | 'needed'> | null,
  eventId: string | undefined,
): { ask: OwnerAsk; press: () => void } {
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [pressAsk] = useState(() => ownerAskPress(setAsk));

  const press = () => {
    if (planWay != null) pressAsk(planWay, eventId, (...asked) => api.askOwners(...asked));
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
        grows
        busy={ask.now === 'sending'}
        onPress={onPress}
        testID={testID}
      />
      {ask.now === 'notSent' && (
        <AskNotSentLine ask={ask} namespace="limitReached" testID={`${testID}.notSent`} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { gap: 6 },
});
