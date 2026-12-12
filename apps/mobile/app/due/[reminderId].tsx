import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { ReminderDueNow } from '../../src/components/budget/ReminderDueNow.tsx';
import { useServerNow } from '../../src/kit/serverNow.ts';
import { useLayout } from '../../src/layout/useLayout.ts';
import { useSignedIn } from '../../src/signedIn.ts';

/** A payment reminder's Due now (sc-102309), over the screen that was open when its push or its bell item was tapped; Close goes back there, or, when the push started the app, to where sign-in lands. */
export default function DueFromReminder() {
  const { reminderId = '' } = useLocalSearchParams<{ reminderId?: string }>();
  const { organisation } = useSignedIn();
  const { kind } = useLayout();
  const now = useServerNow();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (organisation == null) return <Redirect href="/" />;

  return (
    <ReminderDueNow
      key={reminderId}
      reminderId={reminderId}
      kind={kind}
      now={now}
      onClose={close}
    />
  );
}
