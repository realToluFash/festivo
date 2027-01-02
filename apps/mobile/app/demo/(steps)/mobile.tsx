import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';

import { PrimaryButton, QuietButton } from '../../../src/components/Buttons.tsx';
import { focusPicker } from '../../../src/components/CountryPicker.tsx';
import { AnswerInView } from '../../../src/components/Screen.tsx';
import { COUNTRIES } from '../../../src/demo/countries.ts';
import { closeFlow, DemoScreen, NavBar } from '../../../src/demo/DemoScreen.tsx';
import { InsideField } from '../../../src/steps/InsideField.tsx';
import { Heading, Plain, Says } from '../../../src/steps/Lines.tsx';
import {
  closedCountry,
  NO_TEXT,
  numberDraft,
  US_NUMBER,
  US_PHONE,
} from '../../../src/demo/numberNoText.ts';
import { SelectRow } from '../../../src/demo/SelectRow.tsx';
import { mobileRefusal, startCountry } from '../../../src/demo/signUpChecks.ts';
import { signUpEndOf, signUpLanding } from '../../../src/demo/signUpEnd.ts';
import { tokens } from '../../../src/theme/tokens.ts';

type Refusal = NonNullable<ReturnType<typeof mobileRefusal>> & { closed?: boolean };

type Given = {
  via?: string;
  region?: string;
  end?: string;
  state?: string;
  phone?: string;
};

export default function Mobile() {
  const params = useLocalSearchParams<Given>();

  return <MobileNumber key={[params.state, params.phone, params.region].join()} params={params} />;
}

/** The last step, which Skip at the top right passes. */
function MobileNumber({ params }: { params: Given }) {
  const { t } = useTranslation();
  const { via, region, end, state, phone } = params;
  const ending = signUpEndOf(end);
  const short = via === 'google' || via === 'apple';
  const noText = state === 'detailsNoText';
  const draft = numberDraft(noText ? US_PHONE : (phone ?? ''));
  const [country, setCountry] = useState(
    () => COUNTRIES.find(({ code }) => code === draft?.country) ?? startCountry(region),
  );
  const [number, setNumber] = useState(noText ? US_NUMBER : (draft?.number ?? ''));
  const [refused, setRefused] = useState<Refusal | null>(() =>
    noText ? refusal(number, country) : null,
  );
  const field = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);

  const skip = () => router.replace(signUpLanding(ending));

  function send(): void {
    const found = refusal(number, country);
    setRefused(found);
    if (found?.on === 'number') field.current?.focus();
    if (found?.on === 'country') focusPicker(picker);
    if (found != null || country == null) return;
    router.push({
      pathname: '/demo/phone-code',
      params: {
        via: via ?? 'email',
        phone: `${country.dial} ${number.trim()}`,
        end: ending,
        from: 'mobile',
      },
    });
  }

  return (
    <DemoScreen
      nav={
        <NavBar
          left={{ label: t('steps.signOut'), onPress: () => closeFlow('/demo/welcome') }}
          step={short ? [2, 2] : [4, 4]}
          right={{ label: t('steps.skip'), onPress: skip }}
        />
      }
      foot={<PrimaryButton label="Send code" onPress={send} testID="demo.sendCode" />}
    >
      <Heading
        title="Your mobile number"
        intro="So your team can reach you on the day if something goes wrong."
      />
      <View style={styles.row}>
        <SelectRow
          label="Country code"
          country={country}
          onChange={(chosen) => {
            setCountry(chosen);
            if (refused?.on === 'country' || refused?.closed) setRefused(null);
          }}
          compact
          wrong={refused?.on === 'country'}
          pickerRef={picker}
          testID="demo.dial"
        />
        <View style={styles.number}>
          <InsideField
            ref={field}
            label="Mobile number"
            value={number}
            onChangeText={(text) => {
              setNumber(text);
              if (refused?.on === 'number') setRefused(null);
            }}
            state={refused?.on === 'number' ? 'blank' : 'plain'}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            autoFocus
            testID="demo.number"
          />
        </View>
      </View>
      {refused != null && (
        <AnswerInView answer={refused}>
          <Says words={refused.words} attempt={refused} />
          {refused.closed && (
            <View style={styles.carryOn}>
              <QuietButton label={NO_TEXT.carryOn} onPress={skip} testID="demo.carryOn" />
            </View>
          )}
        </AnswerInView>
      )}
      {!refused?.closed && (
        <Plain>We send it a code on WhatsApp, or by text if WhatsApp can’t reach you.</Plain>
      )}
    </DemoScreen>
  );
}

function refusal(number: string, country: ReturnType<typeof startCountry>): Refusal | null {
  const found = mobileRefusal(number, country);
  if (found != null) return found;
  const closed = closedCountry(number, country?.code ?? '');

  return closed == null ? null : { on: 'number', words: NO_TEXT.signUp(closed), closed: true };
}

const styles = StyleSheet.create({
  row: {
    marginTop: tokens.space3xl,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
  },
  number: { flex: 1 },
  carryOn: { alignItems: 'flex-start' },
});
