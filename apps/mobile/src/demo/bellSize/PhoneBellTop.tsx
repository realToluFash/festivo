import { useTranslation } from 'react-i18next';

import { type PhoneTop, usePhoneTop as useAppTop } from '../../components/bellPhoneTop.tsx';
import { BackPill } from '../../components/SettingsParts.tsx';

export type { PhoneTop };

/** The app's top (sc-107962) at the stand-in size rather than the device's. */
export function usePhoneTop(scale: number, titleAt: number): PhoneTop {
  const { t } = useTranslation();

  return useAppTop(scale, titleAt, t('notifications.back'), t('notifications.markAllRead'));
}

export function SizedBack({
  back,
  onPress,
  testID,
}: {
  back: PhoneTop['back'];
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <BackPill
      place={t('notifications.back')}
      back={back.sizing}
      size={back.size}
      onPress={onPress}
      testID={testID}
    />
  );
}
