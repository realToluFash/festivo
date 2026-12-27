import {
  type Account,
  ApiError,
  type OpenedDoorCode,
  type RedeemedDoorCode,
} from '@soirely/api-client';
import { listFormat, phoneLengthProblem } from '@soirely/domain';
import { router, useIsFocused } from 'expo-router';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api, meAtLaunch } from '../api.ts';
import { currentLocale, dateLocale } from '../i18n/index.ts';
import { eventHref } from '../kit/eventNav.ts';
import {
  type CodeLine,
  codeProblem,
  eventLine,
  joinRefusal,
  nameProblem,
  normalCode,
  type Opening,
  openedTo,
  refusedTo,
  sendStop,
  type TooMany,
  tryAgainWords,
} from '../kit/redeem.ts';
import { providerNames } from '../kit/signInRules.ts';
import { meshFor } from '../kit/today.ts';
import { useAccessibilitySizes } from '../layout/useLayout.ts';
import { nextAfterSignIn } from '../challenge.ts';
import { phoneProblemMessage } from '../phoneProblem.ts';
import { reloadSignedIn, signOutThen } from '../signedIn.ts';
import { InsideField } from '../steps/InsideField.tsx';
import { Heading, Says, stepTitle, useStepTitleSize } from '../steps/Lines.tsx';
import { NavBar, StepScreen } from '../steps/StepScreen.tsx';
import { tokens } from '../theme/tokens.ts';
import { AdultConfirm } from './AdultConfirm.tsx';
import { PrimaryButton, QuietButton } from './Buttons.tsx';
import { EventThumb } from './EventThumb.tsx';
import { FieldsAboveSend, useStatusInView } from './FieldsAboveSend.tsx';
import { Glyph } from './Glyph.tsx';
import { focusChecked } from './Field.tsx';
import { deviceNow } from './CreateWalkWindow.tsx';
import { SingleSignOnContinue } from './SingleSignOnContinue.tsx';
import { PrivacyLink } from './LegalLinks.tsx';
import { ProviderButtons, failedOver } from './ProviderSignIn.tsx';
import { useReadOut } from './ReadOut.tsx';
import { ShapeMark } from './StatusMark.tsx';
import { type CodeLeave, NumberFields, PhoneCodeScreen, shownNumber } from './RedeemPhone.tsx';
import { AnswerInView, SETTLED_MS } from './Screen.tsx';
import { putKeysAway } from './keyboardWatch.ts';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { TextAction } from './SummaryRows.tsx';
import { Text } from './Text.tsx';

type Step =
  | {
      kind: 'enter';
      typed: string;
      line: CodeLine | null;
      busy: boolean;
      /** Just signed out: "Signed out." above the heading, until the next step (sc-4235). */
      signedOut?: boolean;
    }
  | TooMany
  | {
      kind: 'event';
      code: string;
      opened: OpenedDoorCode;
      typed?: Typed;
      /** Back from the phone code: an alternative number's line, or sc-72's one refusal. */
      back?: 'alternative' | 'refused' | 'failed';
      /** Just signed out of Join as: "Signed out." above the tile, until the phone code (sc-108230). */
      signedOut?: boolean;
    }
  | { kind: 'member'; organisation: string; eventId: string }
  | {
      kind: 'providerOnly';
      code: string;
      opened: OpenedDoorCode;
      organisation: string;
      providers: string[];
    }
  | {
      kind: 'ssoRequired';
      code: string;
      opened: OpenedDoorCode;
      organisation: string;
      provider: string;
      email: string;
    }
  | {
      kind: 'code';
      code: string;
      opened: OpenedDoorCode;
      handle: string;
      typed: Typed;
    }
  | { kind: 'in'; redeemed: RedeemedDoorCode; event: OpenedDoorCode['event'] };

/** The name, the country and the number signed out, kept for the way back from the phone code. */
interface Typed {
  name: string;
  country: string;
  number: string;
}

interface Opened {
  account: Account | null;
  to: Opening;
}

async function signedInAs(): Promise<Account | null> {
  const me = await meAtLaunch();

  return 'account' in me ? me.account : null;
}

/** Where the code leads for whoever this device is signed in as. */
async function leadsTo(typed: string): Promise<Opening> {
  const normal = normalCode(typed);

  return api.openDoorCode(normal).then(
    (answer) => openedTo(normal, answer),
    (error: unknown) => refusedTo(error),
  );
}

async function opening(typed: string): Promise<Opened> {
  const account = await signedInAs();

  return { account, to: await leadsTo(typed) };
}

/** Where the number starts: the event's country, or the device's when the opening names none. */
function startCountry(opened: OpenedDoorCode): string {
  return opened.event.country === '' ? (deviceNow().country ?? '') : opened.event.country;
}

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Joining with a door code (sc-72), as the app demo's redeem draws it: the code, the event and a name, then You're in. */
export function Redeem({ code, signedOut = false }: { code: string; signedOut?: boolean }) {
  const [step, setStep] = useState<Step>({
    kind: 'enter',
    typed: code,
    line: null,
    busy: code !== '',
    signedOut,
  });
  const [visit, setVisit] = useState(0);
  const [account, setAccount] = useState<Account | null>(null);

  function go(next: Step): void {
    setStep(next);
    setVisit((now) => now + 1);
  }

  function opened(typed: string, { account: who, to }: Opened): void {
    setAccount(who);
    if (to.kind === 'enter') go({ kind: 'enter', typed, line: to.line, busy: false });
    else go(to);
  }

  /** A code typed here and refused keeps the step it was typed on, so the focus and the keys stay (sc-209382). */
  function answered(typed: string, answer: Opened): void {
    if (answer.to.kind !== 'enter') {
      opened(typed, answer);
      return;
    }
    setAccount(answer.account);
    setStep({ kind: 'enter', typed, line: answer.to.line, busy: false });
  }

  // A code in the link, as the QR carries it, is opened at once, as whoever this device is signed in as.
  useEffect(() => {
    let live = true;
    if (code === '')
      void signedInAs().then((who) => {
        if (live) setAccount(who);
      });
    else
      void opening(code).then((answer) => {
        if (live) opened(code, answer);
      });

    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opened once, for the code the link carried
  }, [code]);

  async function left(at: Extract<Step, { kind: 'code' }>, leave: CodeLeave): Promise<void> {
    const back = { kind: 'event' as const, code: at.code, opened: at.opened, typed: at.typed };
    if (leave.kind === 'alternative') {
      go({ ...back, back: 'alternative' });
      return;
    }
    if (leave.kind === 'providerOnly') {
      go({
        kind: 'providerOnly',
        code: at.code,
        opened: at.opened,
        organisation: leave.organisation,
        providers: leave.providers,
      });
      return;
    }
    if (leave.kind === 'ssoRequired') {
      go({ ...leave, code: at.code, opened: at.opened });
      return;
    }
    if (leave.kind === 'refused') {
      const refusal = joinRefusal(leave.error);
      if (refusal.kind === 'tooMany') go(refusal);
      else if (refusal.kind === 'member')
        go({
          kind: 'member',
          organisation: at.opened.event.organisation,
          eventId: at.opened.event.id,
        });
      else go({ ...back, back: refusal.trouble });
      return;
    }
    const { outcome, redeemed } = leave.signedIn;
    if ('challenge' in outcome) {
      // Two-factor is asked before the grant: its code screens over the name and number, then the door code opened again as the account, to join (sc-209382).
      const next = await nextAfterSignIn(outcome, { resume: (who) => resumed(at.code, who) });
      router.push(next);
      go(back);
      return;
    }
    await reloadSignedIn().catch(() => undefined);
    setAccount(outcome.account);
    if (redeemed != null) joined(redeemed, at.opened.event);
  }

  /** Opened again rather than shown from before, so a code stopped meanwhile is refused where it is typed. */
  async function resumed(code: string, who: Account): Promise<() => void> {
    const [to] = await Promise.all([leadsTo(code), reloadSignedIn().catch(() => undefined)]);

    return () => opened(code, { account: who, to });
  }

  // A code that put them on its shift ends on My night over the event's Overview, where they clock in and out (sc-234).
  function joined(redeemed: RedeemedDoorCode, event: OpenedDoorCode['event']): void {
    if (redeemed.shift?.landsOn !== 'night') {
      go({ kind: 'in', redeemed, event });
      return;
    }
    router.replace(eventHref(redeemed.eventId));
    router.push({ pathname: '/events/[id]/my-night', params: { id: redeemed.eventId } });
  }

  const key = `${step.kind}-${visit}`;

  switch (step.kind) {
    case 'enter':
      return (
        <EnterStep
          key={key}
          step={step}
          onContinue={(typed) => {
            setStep({ ...step, typed, line: null, busy: true, signedOut: false });
            void opening(typed).then((answer) => answered(typed, answer));
          }}
          onLine={(line) => setStep({ ...step, line })}
        />
      );
    case 'tooMany':
      return <TooManyStep step={step} />;
    case 'event':
      return (
        <EventStep
          key={key}
          step={step}
          account={account}
          onJoined={(redeemed) => joined(redeemed, step.opened.event)}
          onSent={(handle, typed) =>
            go({ kind: 'code', code: step.code, opened: step.opened, handle, typed })
          }
          onMember={() =>
            go({
              kind: 'member',
              organisation: step.opened.event.organisation,
              eventId: step.opened.event.id,
            })
          }
          onTooMany={go}
          onSignedOut={() => {
            setAccount(null);
            go({ kind: 'event', code: step.code, opened: step.opened, signedOut: true });
          }}
        />
      );
    case 'member':
      return <MemberStep step={step} />;
    case 'ssoRequired':
      return (
        <SsoRequiredStep
          key={key}
          step={step}
          onClose={() => go({ kind: 'enter', typed: '', line: null, busy: false })}
          onSignedIn={async (who) => {
            await reloadSignedIn().catch(() => undefined);
            setAccount(who);
            go({ kind: 'event', code: step.code, opened: step.opened });
          }}
        />
      );
    case 'providerOnly':
      return (
        <ProviderOnlyStep
          key={key}
          step={step}
          onClose={() => go({ kind: 'enter', typed: '', line: null, busy: false })}
          onSignedIn={async (who) => {
            await reloadSignedIn().catch(() => undefined);
            setAccount(who);
            go({ kind: 'event', code: step.code, opened: step.opened });
          }}
        />
      );
    case 'code':
      return (
        <StepScreen
          nav={
            <NavBar
              onLeft={() =>
                go({ kind: 'event', code: step.code, opened: step.opened, typed: step.typed })
              }
              testID="redeem.code.nav"
            />
          }
        >
          <PhoneCodeScreen
            code={step.code}
            handle={step.handle}
            number={shownNumber(step.typed.country, step.typed.number)}
            onLeave={(leave) => void left(step, leave)}
          />
        </StepScreen>
      );
    case 'in':
      return (
        <InStep
          step={step}
          onSignedOut={() => {
            setAccount(null);
            go({ kind: 'enter', typed: '', line: null, busy: false, signedOut: true });
          }}
        />
      );
  }
}

function EventTile({ id }: { id: string }) {
  return (
    <View style={styles.tile}>
      <EventThumb event={{ id, mesh: meshFor(id), photo: null }} side={56} radius={16} />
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

/** "Signed out." as a status above the page's own heading, said without focus moving (sc-4235, Decided 12 Nov). */
function SignedOutLine({ ref }: { ref?: RefObject<ViewInstance | null> }) {
  const { t } = useTranslation();
  const size = useStepTitleSize();
  const words = t('redeem.signedOut');
  useReadOut(words);

  return (
    <View ref={ref} style={styles.signedOut} testID="redeem.signedOut">
      <Glyph name="signOut" size={26} ink={tokens.colorInkSecondary} weight={2.2} />
      <Text size={size} weight="bold" style={[styles.grow, stepTitle(size)]}>
        {words}
      </Text>
    </View>
  );
}

/** SignedOutLine kept in view with the focused field; rendered inside the StepScreen, where the hook finds its scroll (sc-29069). */
function SignedOutInView() {
  const status = useRef<ViewInstance>(null);
  useStatusInView(status, true);

  return <SignedOutLine ref={status} />;
}

function EnterStep({
  step,
  onContinue,
  onLine,
}: {
  step: Extract<Step, { kind: 'enter' }>;
  onContinue: (typed: string) => void;
  onLine: (line: CodeLine | null) => void;
}) {
  const { t } = useTranslation();
  const field = useRef<TextInputInstance>(null);
  const [startedWith] = useState(step.typed);
  const typed = useRef(startedWith);
  const { line } = step;
  const said = line == null ? null : t(`redeem.line.${line}`);

  function send(): void {
    if (step.busy) return;
    const problem = codeProblem(typed.current);
    if (problem != null) {
      onLine(problem);
      focusChecked(field);
      return;
    }
    onContinue(typed.current);
  }

  return (
    <StepScreen
      nav={<NavBar onLeft={close} testID="redeem.nav" />}
      foot={
        <>
          <PrimaryButton
            label={t('redeem.continue')}
            busy={step.busy}
            onPress={send}
            testID="redeem.enter.continue"
          />
          <PrivacyLink docked />
        </>
      }
    >
      {step.signedOut === true && <SignedOutInView />}
      <Heading title={t('redeem.enterTitle')} />
      <View style={styles.fields}>
        <InsideField
          ref={field}
          label={t('redeem.doorCode')}
          defaultValue={startedWith}
          onChangeText={(text) => {
            typed.current = text;
            if (line != null) onLine(null);
          }}
          state={said == null ? 'plain' : 'blank'}
          line={said}
          submitting={step.busy}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          returnKeyType="go"
          submitBehavior="submit"
          onSubmitEditing={send}
          autoFocus={startedWith === ''}
          testID="redeem.enter.code"
        />
        {said != null && (
          <AnswerInView>
            {line === 'refused' || line === 'failed' ? (
              <Refused words={said} />
            ) : (
              <Says words={said} />
            )}
          </AnswerInView>
        )}
      </View>
    </StepScreen>
  );
}

function TooManyStep({ step }: { step: TooMany }) {
  const { t } = useTranslation();

  return (
    <StepScreen nav={<NavBar onLeft={close} testID="redeem.nav" />}>
      <Heading
        title={t('redeem.tooMany')}
        intro={tryAgainWords(t, step, dateLocale())}
        answer={step}
      />
    </StepScreen>
  );
}

/** The event before anything is asked; signed out, a name and a number (sc-72, sc-4235), both kept above Send code with the keys up whenever they fit (sc-97734), and the 18-or-older box docked with it, or with the fields at the accessibility sizes, Privacy under it (sc-206779), where docked it would leave them a strip (sc-206778); signed in, Join as the account. */
function EventStep({
  step,
  account,
  onJoined,
  onSent,
  onMember,
  onTooMany,
  onSignedOut,
}: {
  step: Extract<Step, { kind: 'event' }>;
  account: Account | null;
  onJoined: (redeemed: RedeemedDoorCode) => void;
  onSent: (handle: string, typed: Typed) => void;
  onMember: () => void;
  onTooMany: (tooMany: TooMany) => void;
  onSignedOut: () => void;
}) {
  const { t } = useTranslation();
  const field = useRef<TextInputInstance>(null);
  const name = useRef(step.typed?.name ?? '');
  const number = useRef(step.typed?.number ?? '');
  const numberField = useRef<TextInputInstance>(null);
  const refusalBlock = useRef<ViewInstance>(null);
  const nameBlock = useRef<ViewInstance>(null);
  const numberBlock = useRef<ViewInstance>(null);
  const status = useRef<ViewInstance>(null);
  const blocks = useMemo(
    () => ({ refusal: refusalBlock, name: nameBlock, number: numberBlock, status }),
    [],
  );
  const [country, setCountry] = useState(() => step.typed?.country ?? startCountry(step.opened));
  const [nameSaid, setNameSaid] = useState<string | null>(null);
  const [numberSaid, setNumberSaid] = useState<string | null>(
    step.back === 'alternative' ? t('redeem.phone.alternative') : null,
  );
  const [checked, setChecked] = useState(false);
  const [adult, setAdult] = useState(false);
  const [adultSaid, setAdultSaid] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const adultBox = useRef<ViewInstance>(null);
  const [stoppedAtBox, setStoppedAtBox] = useState<object | null>(null);
  useReadOut(adultSaid, { answer: attempt });
  const over = useAccessibilitySizes();
  const [joining, setJoining] = useState(false);
  const [trouble, setTrouble] = useState<{ words: string; n: number } | null>(() =>
    step.back === 'refused' || step.back === 'failed'
      ? { words: t(step.back === 'refused' ? 'redeem.refused' : 'redeem.line.failed'), n: 1 }
      : null,
  );
  const signedIn = account != null;
  const { event } = step.opened;
  // Set under the two-factor screens, its title waits for the way back to take the screen reader's focus (sc-209382).
  const inFront = useIsFocused();

  function refused(error: unknown): void {
    const refusal = joinRefusal(error);
    if (refusal.kind === 'member') onMember();
    else if (refusal.kind === 'tooMany') onTooMany(refusal);
    else {
      setJoining(false);
      setTrouble((was) => ({
        words: t(refusal.trouble === 'refused' ? 'redeem.refused' : 'redeem.line.failed'),
        n: (was?.n ?? 0) + 1,
      }));
    }
  }

  async function join(): Promise<void> {
    if (joining) return;
    setJoining(true);
    try {
      const redeemed = await api.redeemDoorCode(step.code);
      await reloadSignedIn().catch(() => undefined);
      onJoined(redeemed);
    } catch (error) {
      refused(error);
    }
  }

  function stopAtBox(): void {
    putKeysAway();
    setStoppedAtBox({});
    setTimeout(() => moveScreenReaderFocus(adultBox.current), SETTLED_MS);
  }

  /** Signed out, Send code: the code goes to the number typed, whether or not it has an account (sc-4235). */
  async function send(): Promise<void> {
    if (joining) return;
    setChecked(true);
    const nameWrong = nameProblem(name.current) ? t('redeem.nameBlank') : null;
    const numberWrong = phoneProblemMessage(
      phoneLengthProblem(number.current, country),
      country,
      t,
    );
    setNameSaid(nameWrong);
    setNumberSaid(numberWrong);
    setAdultSaid(adult ? null : t('staffAge.blank'));
    setAttempt((now) => now + 1);
    const stop = sendStop({ name: nameWrong != null, number: numberWrong != null, adult: !adult });
    if (stop != null) {
      if (stop === 'adult') stopAtBox();
      else focusChecked(stop === 'name' ? field : numberField);
      return;
    }
    setJoining(true);
    try {
      const { handle } = await api.sendDoorCodeSignIn(
        step.code,
        name.current.trim(),
        country,
        number.current,
        adult,
      );
      onSent(handle, { name: name.current, country, number: number.current });
    } catch (error) {
      const said = error instanceof ApiError && error.status === 422 ? error.fieldErrors() : {};
      const stop = sendStop({
        name: said.name != null,
        number: said.number != null,
        adult: said.adultConfirmed != null,
      });
      if (stop == null) {
        refused(error);
        return;
      }
      setJoining(false);
      setTrouble(null);
      setNameSaid(said.name ?? null);
      setNumberSaid(said.number ?? null);
      setAdultSaid(said.adultConfirmed == null ? null : t('staffAge.blank'));
      setAttempt((now) => now + 1);
      if (stop === 'adult') stopAtBox();
      else focusChecked(stop === 'name' ? field : numberField);
    }
  }

  const confirm = (
    <AdultConfirm
      on={adult}
      said={adultSaid}
      busy={joining}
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
    <StepScreen
      nav={<NavBar left="close" onLeft={close} testID="redeem.nav" />}
      foot={
        signedIn ? (
          <>
            <PrimaryButton
              label={t('redeem.joinAs', { name: account.name })}
              busy={joining}
              onPress={() => void join()}
              testID="redeem.joinAs"
            />
            <QuietButton
              label={t('redeem.signOut')}
              off={joining}
              onPress={() => signOutThen(onSignedOut)}
              testID="redeem.joinAs.signOut"
            />
          </>
        ) : (
          <View style={styles.sendFoot}>
            {!over && confirm}
            <View style={styles.sendAndPrivacy}>
              <PrimaryButton
                label={t('redeem.phone.sendCode')}
                busy={joining}
                onPress={() => void send()}
                testID="redeem.event.send"
              />
              {!over && <PrivacyLink docked />}
            </View>
          </View>
        )
      }
    >
      {step.signedOut === true && !signedIn && <SignedOutLine ref={status} />}
      <EventTile id={event.id} />
      <Heading
        title={event.name}
        intro={eventLine(t, step.opened, dateLocale())}
        answer={inFront ? step : undefined}
      />
      <FieldsAboveSend refs={blocks} style={styles.fields}>
        {trouble != null && (
          <View ref={refusalBlock}>
            <Refused key={trouble.n} words={trouble.words} />
          </View>
        )}
        {!signedIn && (
          <View ref={nameBlock}>
            <InsideField
              ref={field}
              label={t('redeem.yourName')}
              defaultValue={step.typed?.name ?? ''}
              onChangeText={(text) => {
                name.current = text;
                if (nameSaid != null) setNameSaid(null);
              }}
              onBlur={() => {
                if (checked && nameProblem(name.current)) setNameSaid(t('redeem.nameBlank'));
              }}
              state={nameSaid == null ? 'plain' : 'blank'}
              line={nameSaid}
              submitting={joining}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => numberField.current?.focus()}
              autoFocus={step.typed == null}
              testID="redeem.name.field"
            />
            {nameSaid != null && <Says words={nameSaid} />}
          </View>
        )}
        {!signedIn && (
          <View ref={numberBlock}>
            <NumberFields
              country={country}
              number={step.typed?.number}
              numberRef={numberField}
              said={numberSaid}
              sending={joining}
              onCountry={(code) => {
                setCountry(code);
                if (numberSaid != null) setNumberSaid(null);
              }}
              onNumber={(typed) => {
                number.current = typed;
                if (numberSaid != null) setNumberSaid(null);
              }}
              onSubmit={() => void send()}
            />
          </View>
        )}
      </FieldsAboveSend>
      {!signedIn && over && (
        <View style={styles.adultInScroll}>
          {confirm}
          <PrivacyLink />
        </View>
      )}
    </StepScreen>
  );
}

function MemberStep({ step }: { step: Extract<Step, { kind: 'member' }> }) {
  const { t } = useTranslation();

  return (
    <StepScreen
      nav={<NavBar left="close" onLeft={close} testID="redeem.nav" />}
      foot={
        <PrimaryButton
          label={t('redeem.openEvents')}
          onPress={() => router.replace('/events')}
          testID="redeem.member.events"
        />
      }
    >
      <EventTile id={step.eventId} />
      <Heading
        title={t('redeem.memberTitle', { organisation: step.organisation })}
        intro={t('redeem.memberLine')}
        answer={step}
      />
    </StepScreen>
  );
}

/** The right phone code refused, as sc-69 refuses a password (sc-94849): each linked provider in the platform's order, and signed in, the door code again as the account. */
function ProviderOnlyStep({
  step,
  onClose,
  onSignedIn,
}: {
  step: Extract<Step, { kind: 'providerOnly' }>;
  onClose: () => void;
  onSignedIn: (account: Account) => Promise<void>;
}) {
  const { t } = useTranslation();

  return (
    <StepScreen
      nav={<NavBar left="close" onLeft={onClose} testID="redeem.nav" />}
      foot={<ProviderButtons only={step.providers} onSignedIn={onSignedIn} onFailed={failedOver} />}
    >
      <EventTile id={step.opened.event.id} />
      <Heading
        title={t('signIn.providerOnlyTitle', { organisation: step.organisation })}
        intro={t('signIn.providerOnlyCode', {
          organisation: step.organisation,
          providers: listFormat(currentLocale(), { type: 'disjunction' }).format(
            providerNames(step.providers),
          ),
        })}
        answer={step}
      />
    </StepScreen>
  );
}

/** Required sign-on's refusal at a door code (sc-610), drawn as the Google-or-Apple-only one with the sign-in's sentence and button. */
function SsoRequiredStep({
  step,
  onClose,
  onSignedIn,
}: {
  step: Extract<Step, { kind: 'ssoRequired' }>;
  onClose: () => void;
  onSignedIn: (account: Account) => Promise<void>;
}) {
  const { t } = useTranslation();

  return (
    <StepScreen
      nav={<NavBar left="close" onLeft={onClose} testID="redeem.nav" />}
      foot={
        <SingleSignOnContinue email={step.email} provider={step.provider} onSignedIn={onSignedIn} />
      }
    >
      <EventTile id={step.opened.event.id} />
      <Heading
        title={t('signIn.ssoNotice', {
          organisation: step.organisation,
          provider: step.provider,
        })}
        answer={step}
      />
    </StepScreen>
  );
}

function InStep({
  step,
  onSignedOut,
}: {
  step: Extract<Step, { kind: 'in' }>;
  onSignedOut: () => void;
}) {
  const { t } = useTranslation();
  const { redeemed, event } = step;

  return (
    <StepScreen
      nav={<NavBar left={null} onLeft={() => undefined} testID="redeem.nav" />}
      foot={
        <View style={styles.inFoot}>
          <PrimaryButton
            label={t('redeem.openEvent')}
            onPress={() => router.replace(eventHref(redeemed.eventId))}
            testID="redeem.in.open"
          />
          <View style={styles.you}>
            <Text size={15} weight="semibold">
              {t('redeem.signedInAs', { name: redeemed.name })}
            </Text>
            <TextAction
              label={t('redeem.signOut')}
              plain
              glyph="signOut"
              onPress={() => signOutThen(onSignedOut)}
              testID="redeem.in.signOut"
            />
          </View>
        </View>
      }
    >
      <EventTile id={event.id} />
      <Heading
        title={
          redeemed.jobLabel == null
            ? t('redeem.inTitleNoJob', { event: event.name })
            : t('redeem.inTitle', { event: event.name, job: redeemed.jobLabel })
        }
        intro={t('redeem.endsLine')}
        answer={step}
      />
      {redeemed.shift?.landsOn === 'in' && (
        <NotOnShift job={redeemed.shift.job} why={redeemed.shift.notJoined} />
      )}
    </StepScreen>
  );
}

/** The code's shift was full or over, so they joined without it (sc-234). */
function NotOnShift({ job, why }: { job: string; why: 'full' | 'ended' }) {
  const { t } = useTranslation();

  return (
    <View style={styles.notOn} testID={`redeem.in.${why}`}>
      {why === 'full' ? (
        <ShapeMark kind="ended" side={18} ink={tokens.colorInkSecondary} />
      ) : (
        <Glyph name="clock" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
      )}
      <Text size={15} weight="medium" style={styles.grow}>
        {t(why === 'full' ? 'redeem.notOnFull' : 'redeem.notOnEnded', { job })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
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
  signedOut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    marginBottom: tokens.spaceLg,
  },
  tile: { marginTop: tokens.spaceLg },
  fields: { marginTop: tokens.space3xl, gap: tokens.spaceLg },
  refused: { color: tokens.colorBrokenText },
  inFoot: { gap: tokens.spaceXl },
  sendFoot: { gap: tokens.spaceMd },
  sendAndPrivacy: { gap: tokens.spaceXs },
  adultInScroll: { marginTop: tokens.spaceLg },
  you: { gap: tokens.spaceXs },
});
