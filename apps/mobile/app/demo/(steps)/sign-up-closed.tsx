import { router, useLocalSearchParams } from 'expo-router';
import { getFixedT } from 'i18next';
import { useState } from 'react';

import { useReadOut } from '../../../src/components/ReadOut.tsx';
import { SignupClosedContent } from '../../../src/components/SignupClosedContent.tsx';
import { Text } from '../../../src/components/Text.tsx';
import { goBack, NavBar } from '../../../src/demo/DemoScreen.tsx';
import {
  EMAIL_NOTE,
  SUPPORT,
  closedLang,
  signInFromClosed,
} from '../../../src/demo/signUpClosed.ts';
import { currentLocale } from '../../../src/i18n/index.ts';
import { DemoOnly } from '../../../src/steps/Lines.tsx';
import { tokens } from '../../../src/theme/tokens.ts';

export default function SignUpClosed() {
  const { lang, after } = useLocalSearchParams<{ lang?: string; after?: string }>();
  const t = getFixedT(closedLang(lang, currentLocale()));
  const [note, setNote] = useState<string | null>(null);

  useReadOut(note);

  return (
    <SignupClosedContent
      t={t}
      address={SUPPORT}
      nav={<NavBar left="close" onLeft={goBack} />}
      onEmail={() => setNote(EMAIL_NOTE)}
      onSignIn={() => router.replace(signInFromClosed(after))}
      testID="demo.closed"
    >
      {note != null && (
        <DemoOnly title="Demo: what that opens">
          <Text size={tokens.typeBodyPhone.size}>{note}</Text>
        </DemoOnly>
      )}
    </SignupClosedContent>
  );
}
