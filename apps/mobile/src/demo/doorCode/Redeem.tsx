import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Provider } from '@soirely/api-client';
import Svg, { Path } from 'react-native-svg';
import {
  Keyboard,
  Platform,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { PrimaryButton, QuietButton } from '../../components/Buttons.tsx';
import { OneHeight } from '../../components/OneHeight.tsx';
import { ProviderButton } from '../../components/ProviderSignIn.tsx';
import { focusChecked } from '../../components/Field.tsx';
import { focusPicker } from '../../components/CountryPicker.tsx';
import { LanguageChoice } from '../../components/LanguageChoice.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { ShapeMark } from '../../components/StatusMark.tsx';
import { Text } from '../../components/Text.tsx';
import { useLineSize, WelcomeBrand } from '../../components/Welcome.tsx';
import { meshFor } from '../../kit/today.ts';
import { CodeBoxes, type CodeBoxesHandle } from '../../steps/CodeBoxes.tsx';
import { PasteCode, usePasteCode } from '../PasteCode.tsx';
import { InsideField } from '../../steps/InsideField.tsx';
import { Heading, Says, stepTitle, useStepTitleSize } from '../../steps/Lines.tsx';
import { minutesSeconds, RESEND_SECONDS } from '../../steps/rules.ts';
import { useCountdown } from '../../steps/useCountdown.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Choices } from '../Choices.tsx';
import { COUNTRIES } from '../countries.ts';
import { AuthenticatorStep } from '../AuthenticatorStep.tsx';
import { DemoScreen, NavBar } from '../DemoScreen.tsx';
import { EventThumb } from '../../components/EventThumb.tsx';
import { FieldsAboveSend } from '../../components/FieldsAboveSend.tsx';
import { SETTLED_MS } from '../../components/intoView.ts';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useKeyboardTop } from '../../components/keyboardWatch.ts';
import { HELD_MS } from '../people/PeopleSample.ts';
import { PrivacyLink } from '../LegalLinks.tsx';
import { SAMPLE } from '../samples.ts';
import { SelectRow } from '../SelectRow.tsx';
import { AdultConfirm } from '../staffAge/AdultConfirm.tsx';
import { coverLine, WelcomeFrame } from '../Welcome.tsx';
import { CameraStandIn } from './Camera.tsx';
import {
  EVENT,
  eventLine,
  joinCodeProblem,
  nameProblem,
  ORGANISATION,
  redeemed,
  TRIES_A_MINUTE,
  TRY_AT,
} from './DoorCodeModel.ts';
import {
  joinAs,
  memberTitle,
  notOnShift,
  providerOnlyLine,
  providerOnlyTitle,
  resendIn,
  sentTo,
  tryAgainAt,
  twoFactorIntro,
  W,
  wrongCode,
  youreIn,
} from './DoorCodeWords.ts';
import { SEND_MS } from './HoldItUp.tsx';
import { TurningButton } from './TurningButton.tsx';
import { InsideEvent, You } from './Inside.tsx';
import {
  afterPhoneCode,
  BISI,
  type Flow,
  flowAt,
  flowOn,
  freshFlow,
  KEMI,
  openedBy,
  phoneTitle,
  PROVIDER_ORG,
  redeemKey,
  redeemStateOf,
  refusalOf,
  refusedOnArrival,
  sendCheck,
  signedOut,
  signedOutOnCode,
  stateAfterAuthenticator,
} from './RedeemModel.ts';

type Go = (next: Partial<Flow>) => void;

const PORTUGAL = COUNTRIES.find((one) => one.code === EVENT.country) ?? null;
const NEXT_STEP_MS = 500;

/** Joining with a door code (sc-72, sc-4235): the welcome or the camera, the code, the event and a name, a number and the 18+ box (sc-206778), then inside the event. */
export function RedeemRoute() {
  const params = useLocalSearchParams<{ state?: string; code?: string; back?: string }>();
  const { state, code } = params;
  const name = redeemStateOf(state);
  const door = code == null ? null : redeemed(code);

  return (
    <RedeemFlow key={redeemKey(params)} start={door == null ? flowAt(name) : flowOn(name, door)} />
  );
}

function RedeemFlow({ start }: { start: Flow }) {
  const [flow, setFlow] = useState(start);
  const [visit, setVisit] = useState(0);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const go = useCallback<Go>((next) => {
    setFlow((now) => ({
      ...now,
      held: false,
      more: false,
      signedOut: false,
      authenticatorWrong: false,
      joinRefused: false,
      adult: false,
      adultSaid: null,
      ...next,
    }));
    setVisit((now) => now + 1);
  }, []);
  const signOut = () => go(signedOut());
  const step = `${flow.step}-${visit}`;

  switch (flow.step) {
    case 'welcome':
      return <Welcome onJoinCode={() => go({ step: 'enter', typed: '', said: null })} />;
    case 'camera':
      return (
        <CameraStandIn
          onChip={() => go({ ...freshFlow('event'), code: flow.code, role: flow.code.role })}
        />
      );
    case 'enter':
      return <EnterStep key={step} flow={flow} go={go} />;
    case 'tooMany':
      return (
        <DemoScreen nav={<NavBar onLeft={() => go({ step: 'welcome' })} />}>
          <Heading title={W.tooMany} intro={tryAgainAt(TRY_AT)} answer={flow.step} />
        </DemoScreen>
      );
    case 'named':
      return <NameStep key={step} flow={flow} go={go} locale={locale} />;
    case 'event':
      return <EventStep key={step} flow={flow} go={go} locale={locale} />;
    case 'joinAs':
      return <JoinAsStep key={step} flow={flow} go={go} locale={locale} />;
    case 'member':
      return (
        <DemoScreen
          nav={<NavBar left="close" onLeft={() => go({ step: 'welcome' })} />}
          foot={
            <PrimaryButton
              label={W.openEvents}
              onPress={() => router.push('/demo/events')}
              testID="redeem.member.events"
            />
          }
        >
          <EventTile />
          <Heading title={memberTitle(ORGANISATION)} intro={W.memberLine} answer={flow.step} />
        </DemoScreen>
      );
    case 'code':
      return <PhoneCodeStep key={step} flow={flow} go={go} />;
    case 'twoFactor':
      return <DoorAuthenticatorStep key={step} flow={flow} go={go} />;
    case 'providerOnly':
      return <ProviderOnlyStep key={step} flow={flow} go={go} />;
    case 'in':
      return (
        <DemoScreen
          nav={<NavBar left={null} onLeft={() => undefined} />}
          foot={
            <View style={styles.inFoot}>
              <PrimaryButton
                label={W.openEvent}
                onPress={() => go({ step: 'inside' })}
                testID="redeem.in.open"
              />
              <You who={flow.who} onSignOut={signOut} joining />
            </View>
          }
        >
          <EventTile />
          <Heading
            title={youreIn(EVENT.name, flow.code.job)}
            intro={W.endsLine}
            answer={flow.step}
          />
          {flow.notOn != null && <NotOnShift job={flow.code.job ?? ''} why={flow.notOn} />}
        </DemoScreen>
      );
    case 'inside':
    case 'peopleIn':
      return (
        <InsideEvent
          at={flow.step === 'inside' ? 'overview' : 'people'}
          code={flow.code}
          role={flow.role}
          who={flow.who}
          locale={locale}
          moreAtStart={flow.more}
          deleting={null}
          onAt={(at) => go({ step: at === 'overview' ? 'inside' : 'peopleIn' })}
          onSignOut={signOut}
          onAccount={() => router.push('/demo/settings/account?as=noOrg')}
        />
      );
  }
}

function Welcome({ onJoinCode }: { onJoinCode: () => void }) {
  const line = useLineSize();

  const renderWithTrigger = (trigger: ReactNode) => (
    <WelcomeFrame
      cover
      top={trigger}
      brand={
        <>
          <WelcomeBrand />
          <Text
            weight="bold"
            size={line}
            maxFontSizeMultiplier={1.25}
            style={[styles.onCover, coverLine(line)]}
          >
            {'Plan the event.\nRun the day.'}
          </Text>
        </>
      }
      choices={
        <Choices
          onEmail={() => router.push('/demo/sign-in')}
          onApple={() => router.push('/demo/apple')}
          onGoogle={() => router.push('/demo/organisation?via=google')}
          onCreate={() => router.push('/demo/create')}
          onJoinCode={onJoinCode}
        />
      }
    />
  );

  return <LanguageChoice renderWithTrigger={renderWithTrigger} />;
}

/** The code's shift was full or over, so they joined without it (pm, 26 Nov). */
function NotOnShift({ job, why }: { job: string; why: 'full' | 'over' }) {
  return (
    <View style={styles.notOn} testID={`redeem.in.${why}`}>
      {why === 'full' ? (
        <ShapeMark kind="ended" side={18} ink={tokens.colorInkSecondary} />
      ) : (
        <Glyph name="clock" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
      )}
      <Text size={15} weight="medium" style={styles.notOnWords}>
        {notOnShift(job, why)}
      </Text>
    </View>
  );
}

function EventTile() {
  return (
    <View style={styles.tile}>
      <EventThumb
        event={{ id: EVENT.id, mesh: meshFor(EVENT.id), photo: null }}
        side={56}
        radius={16}
      />
    </View>
  );
}

/** sc-72's one refusal: an alert, said at once; focus stays where it was. */
function Refused({ words }: { words: string }) {
  useReadOut(words, { interrupts: true });

  return (
    <Text size={tokens.typeBody.size} style={styles.refused}>
      {words}
    </Text>
  );
}

function EnterStep({ flow, go }: { flow: Flow; go: Go }) {
  const field = useRef<TextInputInstance>(null);
  const typed = useRef(flow.typed);
  const held = useRef(flow.held);
  const [said, setSaid] = useState(flow.said);
  const [sending, setSending] = useState(flow.held);
  const [tries, setTries] = useState(flow.tries);

  useEffect(() => {
    if (!sending) return;
    const answer = setTimeout(
      () => {
        setSending(false);
        const found = openedBy(flow, typed.current);
        if (found != null) {
          go({
            ...freshFlow('event'),
            code: found,
            role: found.role,
            typed: typed.current,
          });
          return;
        }
        if (tries + 1 >= TRIES_A_MINUTE) {
          go({ step: 'tooMany' });
          return;
        }
        setTries(tries + 1);
        setSaid(W.refused);
      },
      held.current ? HELD_MS : SEND_MS,
    );
    held.current = false;

    return () => clearTimeout(answer);
  }, [sending, tries, flow, go]);

  function send(): void {
    if (sending) return;
    const problem = joinCodeProblem(typed.current);
    setSaid(problem);
    if (problem != null) {
      focusChecked(field);
      return;
    }
    setSending(true);
  }

  return (
    <DemoScreen
      nav={<NavBar onLeft={() => go({ step: 'welcome' })} />}
      foot={
        <>
          <TurningButton
            label={W.continue}
            busy={sending}
            onPress={send}
            testID="redeem.enter.continue"
          />
          <PrivacyLink docked />
        </>
      }
    >
      {flow.signedOut && <SignedOutLine />}
      <Heading title={W.enterCode} />
      <View style={styles.fields}>
        <InsideField
          ref={field}
          label={W.doorCode}
          defaultValue={flow.typed}
          onChangeText={(text) => {
            typed.current = text;
            if (said != null) setSaid(null);
          }}
          state={said == null ? 'plain' : 'blank'}
          line={said}
          submitting={sending}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          returnKeyType="go"
          submitBehavior="submit"
          onSubmitEditing={send}
          autoFocus={!refusedOnArrival(flow)}
          testID="redeem.enter.code"
        />
        {said === W.refused ? <Refused words={said} /> : said != null && <Says words={said} />}
      </View>
    </DemoScreen>
  );
}

/** Signed out, the device-held grant asked a name and nothing else (sc-72, until sc-4235): reached by link only. */
function NameStep({ flow, go, locale }: { flow: Flow; go: Go; locale: string }) {
  const field = useRef<TextInputInstance>(null);
  const name = useRef(flow.name);
  const held = useRef(flow.held);
  const [said, setSaid] = useState(flow.nameSaid);
  const [joining, setJoining] = useState(flow.held);
  const [refusals, setRefusals] = useState(flow.usedUp ? 1 : 0);

  useEffect(() => {
    if (!joining) return;
    const answer = setTimeout(
      () => {
        if (flow.usedUp) {
          setJoining(false);
          setRefusals((now) => now + 1);
          return;
        }
        const who = name.current.trim();
        go({ step: 'in', name: who, who });
      },
      held.current ? HELD_MS : SEND_MS,
    );
    held.current = false;

    return () => clearTimeout(answer);
  }, [joining, flow.usedUp, go]);

  function join(): void {
    if (joining) return;
    const problem = nameProblem(name.current);
    setSaid(problem);
    if (problem != null) {
      focusChecked(field);
      return;
    }
    setJoining(true);
  }

  return (
    <DemoScreen
      nav={<NavBar left="close" onLeft={() => go({ step: 'welcome' })} />}
      foot={
        <TurningButton
          label={joining ? W.joining : W.join}
          busy={joining}
          onPress={join}
          testID="redeem.name.join"
        />
      }
    >
      <EventTile />
      <Heading title={EVENT.name} intro={eventLine(flow.code, locale)} answer={flow.step} />
      <View style={styles.fields}>
        {refusals > 0 && <Refused key={refusals} words={W.refused} />}
        <View>
          <InsideField
            ref={field}
            label={W.yourName}
            defaultValue={flow.name}
            onChangeText={(text) => {
              name.current = text;
              if (said != null) setSaid(null);
            }}
            state={said == null ? 'plain' : 'blank'}
            line={said}
            submitting={joining}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="go"
            submitBehavior="submit"
            onSubmitEditing={join}
            autoFocus={flow.name === '' && !flow.usedUp}
            testID="redeem.name.field"
          />
          {said != null && <Says words={said} />}
        </View>
      </View>
    </DemoScreen>
  );
}

/** sc-4235's name and number; with the keys up, both stay above Send code whenever they fit, the refusal with them (sc-97734). The 18+ box is docked with Send code, and at the accessibility sizes scrolls with the fields, Privacy under it (sc-206779), as docked it would leave them a strip (sc-206778). */
function EventStep({ flow, go, locale }: { flow: Flow; go: Go; locale: string }) {
  const nameField = useRef<TextInputInstance>(null);
  const numberField = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);
  const refusalBlock = useRef<ViewInstance>(null);
  const nameBlock = useRef<ViewInstance>(null);
  const numberBlock = useRef<ViewInstance>(null);
  const blocks = useMemo(
    () => ({ refusal: refusalBlock, name: nameBlock, number: numberBlock }),
    [],
  );
  const refusal = flow.usedUp ? W.refused : flow.failed ? W.failedBody : null;
  const nameFirst = flow.keys != null || (flow.name === '' && !flow.usedUp);
  const keysUp = useKeyboardTop() != null;
  const toNumber = useRef(flow.keys === 'number');
  const name = useRef(flow.name);
  const number = useRef(flow.number);
  const held = useRef(flow.held);
  const [country, setCountry] = useState(PORTUGAL);
  const [nameSaid, setNameSaid] = useState(flow.nameSaid);
  const [numberSaid, setNumberSaid] = useState(flow.numberSaid);
  const [adult, setAdult] = useState(flow.adult);
  const [adultSaid, setAdultSaid] = useState(flow.adultSaid);
  const [attempt, setAttempt] = useState(0);
  const adultBox = useRef<ViewInstance>(null);
  const [stoppedAtBox, setStoppedAtBox] = useState<object | null>(null);
  const [sending, setSending] = useState(flow.held);
  useReadOut(adultSaid, { answer: attempt });
  const over = useAccessibilitySizes();

  // Mobile number is reached as the product reaches it, Next from Your name once the keys have settled: focused as the step mounts, the dock and the lift measured it half arrived (qa #98882).
  useEffect(() => {
    if (!keysUp || !toNumber.current) return undefined;
    const next = setTimeout(() => {
      toNumber.current = false;
      numberField.current?.focus();
    }, SETTLED_MS);

    return () => clearTimeout(next);
  }, [keysUp]);

  useEffect(() => {
    if (!sending) return;
    const sent = setTimeout(
      () =>
        go({
          step: 'code',
          name: name.current.trim(),
          number: number.current.trim(),
          digits: '',
          phone: 'entering',
          texted: false,
          failed: false,
          keys: null,
        }),
      held.current ? HELD_MS : SEND_MS,
    );
    held.current = false;

    return () => clearTimeout(sent);
  }, [sending, go]);

  function send(): void {
    if (sending) return;
    const check = sendCheck({
      name: name.current,
      number: number.current,
      hasCountry: country != null,
      adult,
    });
    setNameSaid(check.nameSaid);
    setNumberSaid(check.numberSaid);
    setAdultSaid(check.adultSaid);
    setAttempt((now) => now + 1);
    switch (check.stop) {
      case 'name':
        focusChecked(nameField);
        break;
      case 'country':
        focusPicker(picker);
        break;
      case 'number':
        focusChecked(numberField);
        break;
      case 'adult':
        Keyboard.dismiss();
        setStoppedAtBox({});
        setTimeout(() => moveScreenReaderFocus(adultBox.current), SETTLED_MS);
        break;
      case null:
        setSending(true);
    }
  }

  const confirm = (
    <AdultConfirm
      on={adult}
      said={adultSaid}
      busy={sending}
      onChange={(on) => {
        setAdult(on);
        setAdultSaid(null);
      }}
      boxRef={adultBox}
      stopped={stoppedAtBox}
      testID="redeem.event.adult"
    />
  );

  return (
    <DemoScreen
      nav={<NavBar left="close" onLeft={() => go({ step: 'welcome' })} />}
      foot={
        <View style={styles.sendFoot}>
          {!over && confirm}
          <View style={styles.sendAndPrivacy}>
            <TurningButton
              label={W.sendCode}
              busy={sending}
              onPress={send}
              testID="redeem.event.send"
            />
            {!over && <PrivacyLink docked />}
          </View>
        </View>
      }
    >
      {flow.signedOut && <SignedOutLine />}
      <EventTile />
      <Heading title={EVENT.name} intro={eventLine(flow.code, locale)} answer={flow.step} />
      <FieldsAboveSend refs={blocks} style={styles.fields}>
        {refusal != null && (
          <View ref={refusalBlock}>
            <Refused words={refusal} />
          </View>
        )}
        <View ref={nameBlock}>
          <InsideField
            ref={nameField}
            label={W.yourName}
            defaultValue={flow.name}
            onChangeText={(text) => {
              name.current = text;
              if (nameSaid != null) setNameSaid(null);
            }}
            state={nameSaid == null ? 'plain' : 'blank'}
            line={nameSaid}
            submitting={sending}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => numberField.current?.focus()}
            autoFocus={nameFirst}
            testID="redeem.event.name"
          />
          {nameSaid != null && <Says words={nameSaid} />}
        </View>
        <View ref={numberBlock}>
          {/* As PhoneEntry: the code over the number from the accessibility sizes on, and a fresh row on a live text-size change (sc-78438). */}
          <View key={over ? 'over' : 'beside'} style={over ? styles.phoneOver : styles.phoneRow}>
            <SelectRow
              label={W.countryCode}
              country={country}
              onChange={setCountry}
              compact
              pickerRef={picker}
              testID="redeem.event.country"
            />
            <View style={over ? undefined : styles.grow}>
              <InsideField
                ref={numberField}
                label={W.mobileNumber}
                defaultValue={flow.number}
                onChangeText={(text) => {
                  number.current = text;
                  if (numberSaid != null) setNumberSaid(null);
                }}
                state={numberSaid == null ? 'plain' : 'blank'}
                line={numberSaid}
                submitting={sending}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                returnKeyType="go"
                submitBehavior="submit"
                onSubmitEditing={send}
                testID="redeem.event.number"
              />
            </View>
          </View>
          {numberSaid != null && <Says words={numberSaid} />}
        </View>
      </FieldsAboveSend>
      {over && (
        <View style={styles.adultInScroll}>
          {confirm}
          <PrivacyLink />
        </View>
      )}
    </DemoScreen>
  );
}

// Apple then Google on iPhone, Google then Apple on Android (sc-29076), whatever order the account lists them in.
const IOS_ORDER: readonly Provider[] = ['apple', 'google'];
const ANDROID_ORDER: readonly Provider[] = ['google', 'apple'];

const PROVIDER_LABELS: Record<Provider, string> = {
  google: 'Continue with Google',
  apple: 'Continue with Apple',
};

/** The right phone code refused, as sc-69 refuses a password (sc-94849): each linked provider and no other, in the platform's order (sc-29076). Signed in, the door code's page is back and Join as admits her. */
function ProviderOnlyStep({ flow, go }: { flow: Flow; go: Go }) {
  const [busy, setBusy] = useState(false);
  const providers = flow.providers ?? [];
  const ordered = (Platform.OS === 'android' ? ANDROID_ORDER : IOS_ORDER).filter((provider) =>
    providers.includes(provider),
  );

  useEffect(() => {
    if (!busy) return;
    const next = setTimeout(
      () => go({ step: 'joinAs', who: BISI.account, providers: null }),
      NEXT_STEP_MS,
    );

    return () => clearTimeout(next);
  }, [busy, go]);

  return (
    <DemoScreen
      nav={<NavBar left="close" onLeft={() => go(freshFlow())} />}
      foot={
        <OneHeight style={styles.providers}>
          {ordered.map((provider) => (
            <ProviderButton
              key={provider}
              provider={provider}
              label={PROVIDER_LABELS[provider]}
              onPress={() => setBusy(true)}
              busy={busy}
              testID={`redeem.providerOnly.${provider}`}
            />
          ))}
        </OneHeight>
      }
    >
      <EventTile />
      <Heading
        title={providerOnlyTitle(PROVIDER_ORG)}
        intro={providerOnlyLine(PROVIDER_ORG, providers)}
        answer={flow.step}
      />
    </DemoScreen>
  );
}

function PhoneCodeStep({ flow, go }: { flow: Flow; go: Go }) {
  const boxes = useRef<CodeBoxesHandle>(null);
  const [texted, setTexted] = useState(flow.texted);
  const [textFailed, setTextFailed] = useState(flow.textFailed);
  const [textFailsNext, setTextFailsNext] = useState(flow.textFails && !flow.textFailed);
  const [digits, setDigits] = useState(flow.digits);
  const [status, setStatus] = useState(flow.phone);
  const [done, setDone] = useState(false);
  const { left, restart } = useCountdown(RESEND_SECONDS);
  const spent = status === 'expired' || status === 'exhausted';
  const refusal = refusalOf(status, texted);
  const shown = `${PORTUGAL?.dial ?? ''} ${flow.number}`.trim();
  const paste = usePasteCode((found) => {
    setDigits(found);
    if (status === 'wrong' || status === 'failed') setStatus('entering');
    boxes.current?.focusChecked();
    check(found);
  });

  useEffect(() => {
    if (flow.phone === 'wrong') boxes.current?.refuse();
  }, [flow.phone]);

  useEffect(() => {
    if (!done) return;
    const next = setTimeout(() => go(afterPhoneCode(flow)), NEXT_STEP_MS);

    return () => clearTimeout(next);
  }, [done, flow, go]);

  function check(full: string): void {
    if (full === SAMPLE.code) {
      setDone(true);
      return;
    }
    setStatus('wrong');
    boxes.current?.refuse();
  }

  function sendNew(): void {
    setStatus('entering');
    setDigits('');
    restart();
    boxes.current?.focus();
  }

  return (
    <DemoScreen nav={<NavBar onLeft={() => go({ step: 'event', held: false })} />}>
      <Heading title={phoneTitle(texted)} intro={sentTo(shown, texted)} />
      {refusal != null && (
        <View style={styles.refusal}>
          <Refusal title={refusal.title} body={refusal.body} />
        </View>
      )}
      <View style={styles.boxes}>
        <CodeBoxes
          ref={boxes}
          label={W.codeLabel}
          value={digits}
          onChange={(next) => {
            setDigits(next);
            paste.typed();
            if (next !== '' && (status === 'wrong' || status === 'failed')) setStatus('entering');
          }}
          onFull={check}
          done={done}
          line={status === 'wrong' && digits === '' ? wrongCode(texted) : null}
          testID="redeem.code"
        />
        {status === 'wrong' && digits === '' && <Says words={wrongCode(texted)} />}
        {!done && !spent && <PasteCode nothing={paste.nothing} onText={paste.onText} />}
      </View>
      {!done && (
        <View style={styles.ways}>
          {!texted && status !== 'exhausted' && (
            <QuietButton
              label={W.textInstead}
              onPress={() => {
                if (textFailsNext) {
                  setTextFailsNext(false);
                  setTextFailed(true);
                  return;
                }
                setTextFailed(false);
                setTexted(true);
                sendNew();
              }}
              testID="redeem.code.text"
            />
          )}
          <QuietButton
            label={left > 0 && !spent ? resendIn(minutesSeconds(left)) : W.sendNew}
            off={left > 0 && !spent}
            onPress={sendNew}
            testID="redeem.code.resend"
          />
          {textFailed && !texted && <Says words={W.textFailed} />}
        </View>
      )}
    </DemoScreen>
  );
}

/** Two-factor before the grant (sc-209382): the right code goes back to the same door code to join as the account, Back to its name and number. */
function DoorAuthenticatorStep({ flow, go }: { flow: Flow; go: Go }) {
  const door = stateAfterAuthenticator(flow);

  return (
    <AuthenticatorStep
      title={W.twoFactorTitle}
      intro={twoFactorIntro(KEMI.email)}
      label={W.codeLabel}
      wrongWords={W.twoFactorWrong}
      wrongAtStart={flow.authenticatorWrong}
      onPassed={() => go(flowOn(door, flow.code))}
      onRecovery={() =>
        router.push({
          pathname: '/demo/recovery',
          params: { email: KEMI.email, door, code: flow.code.code },
        })
      }
      onLost={() => router.push({ pathname: '/demo/lost', params: { email: KEMI.email } })}
      onBack={() => go({ step: 'event' })}
    />
  );
}

/** Signed in, only Join as takes a use; on a code stopped meanwhile it meets the one refusal and stays (sc-209382). */
function JoinAsStep({ flow, go, locale }: { flow: Flow; go: Go; locale: string }) {
  const [joining, setJoining] = useState(false);
  const [refusals, setRefusals] = useState(flow.joinRefused ? 1 : 0);
  const stopped = flow.stops != null;

  useEffect(() => {
    if (!joining) return;
    const answer = setTimeout(() => {
      if (!stopped) {
        go({ step: 'in' });
        return;
      }
      setJoining(false);
      setRefusals((now) => now + 1);
    }, SEND_MS);

    return () => clearTimeout(answer);
  }, [joining, stopped, go]);

  return (
    <DemoScreen
      nav={<NavBar left="close" onLeft={() => go({ step: 'welcome' })} />}
      foot={
        <>
          <TurningButton
            label={joinAs(flow.who)}
            busy={joining}
            onPress={() => setJoining(true)}
            testID="redeem.joinAs"
          />
          <QuietButton
            label={W.signOut}
            off={joining}
            onPress={() => go(signedOutOnCode(flow.code))}
            testID="redeem.joinAs.signOut"
          />
        </>
      }
    >
      <EventTile />
      <Heading title={EVENT.name} intro={eventLine(flow.code, locale)} answer={flow.step} />
      {refusals > 0 && (
        <View style={styles.fields}>
          <Refused key={refusals} words={W.refused} />
        </View>
      )}
    </DemoScreen>
  );
}

/** The app's phone-step refusals, in red above the boxes as the board draws them, read out as they come. */
function Refusal({ title, body }: { title: string; body: string }) {
  useReadOut(`${title}. ${body}`, { interrupts: true });

  return (
    <View style={styles.refusalWords}>
      <Text size={16} weight="semibold" style={styles.refusedTitle}>
        {title}
      </Text>
      <Text size={15} style={styles.secondary}>
        {body}
      </Text>
    </View>
  );
}

/** "Signed out." as a status above the page's own heading, said without focus moving (sc-4235, Decided 12 Nov). */
function SignedOutLine() {
  const size = useStepTitleSize();
  useReadOut(W.signedOut);

  return (
    <View style={styles.signedOut} testID="redeem.signedOut">
      <Svg
        width={26}
        height={26}
        viewBox="0 0 24 24"
        fill="none"
        stroke={tokens.colorInkSecondary}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <Path d="m16 17 5-5-5-5" />
        <Path d="M21 12H9" />
      </Svg>
      <Text size={size} weight="bold" style={[styles.grow, stepTitle(size)]}>
        {W.signedOut}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  signedOut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    marginBottom: tokens.spaceLg,
  },
  onCover: { color: tokens.colorInkOnDark },
  secondary: { color: tokens.colorInkSecondary },
  tile: { marginTop: tokens.spaceLg },
  fields: { marginTop: tokens.space3xl, gap: tokens.spaceLg },
  phoneRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  phoneOver: { gap: tokens.spaceSm },
  refused: { color: tokens.colorBrokenText },
  refusal: { marginTop: tokens.space3xl },
  refusalWords: { gap: tokens.spaceXxs },
  refusedTitle: { color: tokens.colorBrokenText },
  boxes: { marginTop: tokens.space3xl },
  notOn: {
    marginTop: tokens.spaceLg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  notOnWords: { flex: 1, minWidth: 0 },
  ways: { marginTop: tokens.spaceLg, alignItems: 'flex-start' },
  inFoot: { gap: tokens.spaceXl },
  sendFoot: { gap: tokens.spaceMd },
  sendAndPrivacy: { gap: tokens.spaceXs },
  adultInScroll: { marginTop: tokens.spaceLg },
  providers: { gap: tokens.spaceLg },
});
