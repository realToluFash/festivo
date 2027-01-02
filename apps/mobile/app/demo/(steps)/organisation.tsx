import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../../src/components/Buttons.tsx';
import { CountryPicker, focusPicker } from '../../../src/components/CountryPicker.tsx';
import { Field, focusChecked, TextField } from '../../../src/components/Field.tsx';
import { Notice } from '../../../src/components/Notice.tsx';
import { OrgTile } from '../../../src/components/OrgTile.tsx';
import { Text } from '../../../src/components/Text.tsx';
import { Pending } from '../../../src/components/Pending.tsx';
import { OrganisationStep } from '../../../src/demo/organisationBar/OrganisationStep.tsx';
import { CountryFits, Heading } from '../../../src/demo/organisationBar/PageWords.tsx';
import {
  inputGrowth,
  readingOf,
  READ_MS,
} from '../../../src/demo/organisationBar/organisationBarRules.ts';
import { ManagedBanner } from '../../../src/demo/Managed.tsx';
import { SAMPLE } from '../../../src/demo/samples.ts';
import { useWindowDimensions } from '../../../src/layout/useWindowDimensions.ts';
import { managedStateOf, managedStep } from '../../../src/demo/signUpEnd.ts';
import { InsideField, LABEL_LARGE } from '../../../src/steps/InsideField.tsx';
import { Plain, Says } from '../../../src/steps/Lines.tsx';
import { COUNTRY_BLANK, startCountry } from '../../../src/demo/signUpChecks.ts';
import { tokens } from '../../../src/theme/tokens.ts';
import { TermsLine } from '../../../src/demo/termsAtFounding/TermsLine.tsx';
import { TermsRefused } from '../../../src/demo/termsAtFounding/TermsRefused.tsx';
import { NotAvailableLine } from '../../../src/demo/countryNotAvailable/NotAvailableLine.tsx';
import {
  detailsFocus,
  detailsStart,
  notAvailable,
} from '../../../src/demo/countryNotAvailable/rules.ts';
import {
  FOUNDED_LANDING,
  type TermsAsk,
  askedViewOf,
  termsAskOf,
  termsModeOf,
  termsNameOf,
  termsPressed,
  termsRefusal,
} from '../../../src/demo/termsAtFounding/terms.ts';

const WAIT_MS = 600;

export default function Organisation() {
  const { state, via, hold } = useLocalSearchParams<{
    state?: string;
    via?: string;
    hold?: string;
  }>();
  const reading = readingOf(state, hold);
  const [read, setRead] = useState(reading === 'none');

  useEffect(() => {
    if (reading !== 'timed') return;
    const timer = setTimeout(() => setRead(true), READ_MS);

    return () => clearTimeout(timer);
  }, [reading]);

  if (!read) {
    return (
      <OrganisationStep short={via === 'google'} waiting>
        <Pending />
      </OrganisationStep>
    );
  }

  return <Ready state={reading === 'none' ? state : undefined} via={via} />;
}

function Ready({ state, via }: { state: string | undefined; via: string | undefined }) {
  const managed = managedStateOf(state);
  // Start my own organisation instead: the tap the founding fields' heading answers.
  const [withdrawn, setWithdrawn] = useState<object | undefined>(undefined);
  const asked = askedViewOf(state, withdrawn);

  if (managed != null) return <Managed step={managedStep(managed)} short={via === 'google'} />;
  if (asked == null) return <OwnOrganisation />;

  return (
    <OrganisationStep short={via === 'google'}>
      {asked === 'waiting' ? (
        <Heading
          title={`Waiting for ${SAMPLE.organisation} to approve you`}
          intro={`We’ll email ${SAMPLE.email} when somebody there answers.`}
        />
      ) : (
        <Heading title="Your organisation" answer={withdrawn} />
      )}
      {asked === 'waiting' ? (
        <WaitingToJoin onWithdrawn={() => setWithdrawn({})} />
      ) : (
        <FoundOrganisation />
      )}
    </OrganisationStep>
  );
}

/** Waiting for an organisation the person asked to join; Start my own organisation instead withdraws the request and leaves the founding fields alone, on the same step, as `complete-profile.tsx` does. */
function WaitingToJoin({ onWithdrawn }: { onWithdrawn: () => void }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(onWithdrawn, WAIT_MS);

    return () => clearTimeout(timer);
  }, [busy, onWithdrawn]);

  return (
    <View style={styles.form}>
      <Notice
        tone="attention"
        mark={tokens.marks.progress.glyph}
        title="Waiting for approval"
        body="asked 10 Dec at 14:05"
      />
      <Text size={tokens.typeBodyPhone.size}>
        {`Your details are saved. Until somebody at ${SAMPLE.organisation} approves you, there is nothing of theirs to see.`}
      </Text>
      <SecondaryButton
        label="Start my own organisation instead"
        off={busy}
        onPress={() => setBusy(true)}
        testID="demo.organisation.startOwnInstead"
      />
    </View>
  );
}

/** After withdrawing, laid out as the product's `FoundOrganisation`: labels over the fields, and Save and continue in the content under Country with sc-150522's line over it, naming no organisation (pm, #153042), unless ?terms=unpublished; a save refused for the Terms (sc-158263) keeps every field, its words over the line. */
function FoundOrganisation() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ region?: string; terms?: string; country?: string }>();
  const { region, terms } = params;
  const [ask, setAsk] = useState(() => termsAskOf(termsModeOf(terms)));
  const [told, setTold] = useState<object | undefined>(undefined);
  const opening = detailsStart(region, params.country);
  // sc-158263's states are about a press that reached the API, so they open with a name to press with.
  const [name, setName] = useState(() =>
    ask.refuses || ask.told ? termsNameOf(terms) : opening.announce ? SAMPLE.organisation : '',
  );
  const [country, setCountry] = useState(() => opening.code ?? startCountry(region)?.code ?? '');
  const [announce, setAnnounce] = useState(opening.announce);
  const [answer, setAnswer] = useState<object | undefined>(undefined);
  const refused = notAvailable(country) ? t('forms.countryNotReleased', { lng: 'en' }) : null;
  const [blank, setBlank] = useState(false);
  const [noCountry, setNoCountry] = useState(false);
  const [press, setPress] = useState<{ refusal: TermsAsk | null } | null>(null);
  const saving = press != null;
  const field = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);

  useEffect(() => {
    if (press == null) return;
    const timer = setTimeout(() => {
      if (press.refusal == null) {
        router.replace(FOUNDED_LANDING);
        return;
      }
      setAsk(press.refusal);
      setTold({});
      setPress(null);
    }, WAIT_MS);

    return () => clearTimeout(timer);
  }, [press]);

  function found(): void {
    setAsk(termsPressed(ask));
    const nameBlank = name.trim() === '';
    const first = detailsFocus({ nameBlank, country: country === '' ? null : country });
    setBlank(nameBlank);
    setNoCountry(country === '');
    if (refused != null) {
      setAnnounce(true);
      setAnswer({});
    }
    if (first === 'name') focusChecked(field);
    else if (first === 'country') focusPicker(picker);
    else setPress({ refusal: termsRefusal(ask) });
  }

  return (
    <View style={styles.form}>
      <View style={styles.fields}>
        <Field
          label="Organisation name"
          error={blank ? 'Add your organisation’s name to carry on.' : undefined}
          help="Your events belong to it. You can rename it later."
        >
          <TextField
            ref={field}
            wrong={blank}
            submitting={saving}
            value={name}
            onChangeText={(text) => {
              setName(text);
              setBlank(false);
            }}
            autoComplete="organization"
            textContentType="organizationName"
            autoCapitalize="words"
            accessibilityLabel="Organisation name"
            testID="demo.organisation"
          />
        </Field>
        <Field
          label="Country"
          error={refused ?? (noCountry ? COUNTRY_BLANK : undefined)}
          errorAside={refused != null}
        >
          <CountryFits code={country}>
            <CountryPicker
              label="Country"
              value={country}
              onChange={(code) => {
                setCountry(code);
                setNoCountry(false);
                setAnnounce(true);
                setAnswer({});
              }}
              disabled={saving}
              wrong={noCountry || refused != null}
              pickerRef={picker}
              testID="demo.country"
            />
          </CountryFits>
          {refused != null && (
            <View style={styles.line}>
              <NotAvailableLine
                words={refused}
                announce={announce}
                answer={answer}
                testID="demo.country.notAvailable"
              />
            </View>
          )}
        </Field>
      </View>
      <View style={styles.foot}>
        {ask.told && <TermsRefused answer={told} gap="xs" />}
        {ask.line && <TermsLine name="" testID="demo.organisation.terms" />}
        <PrimaryButton
          label={saving ? 'Saving…' : 'Save and continue'}
          onPress={found}
          busy={saving}
          testID="demo.organisation.save"
        />
      </View>
    </View>
  );
}

/** The organisation on its own step: its name, and its country set from the phone's region; Continue founds it, so sc-150522's Terms line sits over it, naming no organisation (pm, #153042), unless ?terms=unpublished; a Continue refused for the Terms (sc-158263) stays on the step, its words over the line. */
function OwnOrganisation() {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const params = useLocalSearchParams<{
    via?: string;
    region?: string;
    terms?: string;
    country?: string;
  }>();
  const { via, region, terms } = params;
  const short = via === 'google';
  const opening = detailsStart(region, params.country);
  const [name, setName] = useState(() =>
    terms != null ? termsNameOf(terms) : opening.announce ? SAMPLE.organisation : '',
  );
  const [ask, setAsk] = useState(() => termsAskOf(termsModeOf(terms)));
  const [told, setTold] = useState<object | undefined>(undefined);
  const [refusing, setRefusing] = useState<TermsAsk | null>(null);
  const [country, setCountry] = useState(() => opening.code ?? startCountry(region)?.code ?? '');
  const [announce, setAnnounce] = useState(opening.announce);
  const [answer, setAnswer] = useState<object | undefined>(undefined);
  const refused = notAvailable(country) ? t('forms.countryNotReleased', { lng: 'en' }) : null;
  const [blank, setBlank] = useState(false);
  const [noCountry, setNoCountry] = useState(false);
  const field = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);

  useEffect(() => {
    if (refusing == null) return;
    const timer = setTimeout(() => {
      setAsk(refusing);
      setTold({});
      setRefusing(null);
    }, WAIT_MS);

    return () => clearTimeout(timer);
  }, [refusing]);

  function next(): void {
    setAsk(termsPressed(ask));
    const nameBlank = name.trim() === '';
    const first = detailsFocus({ nameBlank, country: country === '' ? null : country });
    setBlank(nameBlank);
    setNoCountry(country === '');
    if (refused != null) {
      setAnnounce(true);
      setAnswer({});
    }
    if (first === 'name') {
      field.current?.focus();
      return;
    }
    if (first === 'country') {
      focusPicker(picker);
      return;
    }
    const refusal = termsRefusal(ask);
    if (refusal != null) {
      setRefusing(refusal);
      return;
    }
    router.push({ pathname: '/demo/mobile', params: { via: via ?? 'email' } });
  }

  return (
    <OrganisationStep
      short={short}
      foot={
        <View style={styles.foot}>
          {ask.told && <TermsRefused answer={told} gap="xs" />}
          {ask.line && <TermsLine name="" testID="demo.organisation.terms" />}
          <PrimaryButton
            label={refusing != null ? 'Saving…' : 'Continue'}
            onPress={next}
            busy={refusing != null}
            testID="demo.continue"
          />
        </View>
      }
    >
      <Heading title="Your organisation" />
      <View style={styles.first}>
        <InsideField
          ref={field}
          label="Organisation name"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setBlank(false);
          }}
          state={blank ? 'blank' : 'plain'}
          autoCapitalize="words"
          autoComplete="organization"
          textContentType="organizationName"
          returnKeyType="done"
          maxFontSizeMultiplier={inputGrowth(LABEL_LARGE, fontScale)}
          submitting={refusing != null}
          testID="demo.organisation"
        />
        {blank && <Says words="Enter your organisation’s name." />}
      </View>
      <Plain>Your events belong to it. You can rename it later.</Plain>
      <View style={styles.next}>
        <Field
          label="Country"
          error={refused ?? (noCountry ? COUNTRY_BLANK : undefined)}
          errorAside={refused != null}
        >
          <CountryFits code={country}>
            <CountryPicker
              label="Country"
              value={country}
              onChange={(code) => {
                setCountry(code);
                setNoCountry(false);
                setAnnounce(true);
                setAnswer({});
              }}
              disabled={refusing != null}
              wrong={noCountry || refused != null}
              pickerRef={picker}
              testID="demo.country"
            />
          </CountryFits>
          {refused != null && (
            <View style={styles.line}>
              <NotAvailableLine
                words={refused}
                announce={announce}
                answer={answer}
                testID="demo.country.notAvailable"
              />
            </View>
          )}
        </Field>
      </View>
    </OrganisationStep>
  );
}

/** No Change your main email address here: Account settings is behind the onboarding gate (sc-563). */
function Managed({ step, short }: { step: ReturnType<typeof managedStep>; short: boolean }) {
  const { offer } = step;
  const next = () =>
    router.push({
      pathname: '/demo/mobile',
      params: { via: short ? 'google' : 'email', end: step.end },
    });

  return (
    <OrganisationStep
      short={short}
      foot={
        <PrimaryButton
          label={step.action}
          onPress={next}
          testID={offer ? 'organisation.managed.ask' : 'demo.continue'}
        />
      }
    >
      <Heading title="Your organisation" />
      <View style={styles.managed}>
        {offer && (
          <View style={styles.panel} accessible>
            <OrgTile name={SAMPLE.organisation} size="card" />
            <View style={styles.words}>
              <Text size={tokens.typeRowTitle.size} weight="semibold">
                {`${SAMPLE.organisation} uses Soirely`}
              </Text>
              <Text size={tokens.typeSmall.size} muted>
                Somebody there approves you before you see anything.
              </Text>
            </View>
          </View>
        )}
        <ManagedBanner way={step.way} testID="organisation.managed" />
      </View>
    </OrganisationStep>
  );
}

const styles = StyleSheet.create({
  foot: { gap: tokens.spaceXs },
  first: { marginTop: tokens.space3xl },
  next: { marginTop: tokens.spaceXl },
  line: { marginTop: tokens.spaceSm },
  form: { gap: tokens.space3xl },
  fields: { gap: tokens.spaceXl },
  managed: { marginTop: tokens.space3xl, gap: tokens.spaceXl },
  panel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
  },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
});
