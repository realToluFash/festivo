import { PASSWORD_MINIMUM_LENGTH, meetsPasswordLength } from '@soirely/domain';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { NativeStackNavigationProp } from 'expo-router/native-stack';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../src/api.ts';
import { FOCUS_WAITS, onArrival, useFocusOnArrival } from '../src/components/arrivalFocus.ts';
import { PrimaryButton } from '../src/components/Buttons.tsx';
import { focusChecked, keysStayDown } from '../src/components/Field.tsx';
import { LegalLinks } from '../src/components/LegalLinks.tsx';
import { AboveKeyboardView } from '../src/components/Screen.tsx';
import { Notice } from '../src/components/Notice.tsx';
import { dateLocale } from '../src/i18n/index.ts';
import { useFieldRefusal } from '../src/kit/fieldRefusal.ts';
import { emailMessage } from '../src/kit/formChecks.ts';
import { useReadOut, useSendingWords } from '../src/components/ReadOut.tsx';
import { holdRegistration } from '../src/pendingRegistration.ts';
import {
  type RegistrationFieldError,
  type RegistrationStatus,
  registrationRefusal,
} from '../src/registration.ts';
import { FieldLine, InsideField } from '../src/steps/InsideField.tsx';
import { Heading, Says } from '../src/steps/Lines.tsx';
import { NavBar, StepScreen } from '../src/steps/StepScreen.tsx';
import { tokens } from '../src/theme/tokens.ts';
import { isSignupClosed, replaceWithClosedSignup } from '../src/signupClosed.ts';
import { signInOver } from '../src/steps/signInOver.ts';

type Which = 'name' | 'email' | 'password';

/** The first of four steps: name, email and password. Back from the email code returns here, the address kept to fix. */
export default function Register() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string; timedOut?: string }>();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const [status, setStatus] = useState<RegistrationStatus>({ kind: 'ready' });
  const [name, setName] = useState('');
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  // Said without moving focus from Password; it goes once Create account is pressed (sc-29923).
  const [line, setLine] = useState<string | null>(null);
  // Checked before sending; a refusal from the server shows the same way.
  const [checked, setChecked] = useState<Partial<Record<Which, string>>>({});
  const nameField = useRef<TextInputInstance>(null);
  const emailField = useRef<TextInputInstance>(null);
  const passwordField = useRef<TextInputInstance>(null);
  const opensOnName = params.email == null;
  const opensOnEmail = params.email != null && params.timedOut == null;
  const long = meetsPasswordLength(password);
  const busy = status.kind === 'submitting';
  const sendingSaid = useSendingWords(busy ? t('register.submitting') : undefined);
  const locked = status.kind === 'rateLimited';
  const liftsAt = locked ? status.liftsAt : null;
  const refused = status.kind === 'refused' ? status.fields : {};

  useReadOut(line);
  useFocusOnArrival(nameField, opensOnName);
  useFocusOnArrival(emailField, opensOnEmail);

  // Back over the email code, this screen is still mounted with the password in it.
  const [timedOutAt, setTimedOutAt] = useState<string | undefined>(undefined);
  if (params.timedOut !== timedOutAt) {
    setTimedOutAt(params.timedOut);
    if (params.timedOut != null) {
      setPassword('');
      if (params.email != null) setEmail(params.email);
      setChecked({});
      setStatus({ kind: 'ready' });
      setLine(t('register.timedOut'));
    }
  }

  useEffect(() => {
    if (params.timedOut == null) return;

    focusChecked(passwordField);
    // Android ignores a focus on this screen while the email code is still sliding off it (sc-29923).
    return onArrival(navigation, () => focusChecked(passwordField));
  }, [navigation, params.timedOut]);

  useEffect(() => {
    if (liftsAt == null) return;

    const lift = setTimeout(() => setStatus({ kind: 'ready' }), Math.max(0, liftsAt - Date.now()));

    return () => clearTimeout(lift);
  }, [liftsAt]);

  function words(which: Which): string | null {
    return checked[which] ?? refusalWords(refused[which], t);
  }

  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);

  async function submit(): Promise<void> {
    if (busy || locked) return;

    setLine(null);
    const found: Partial<Record<Which, string>> = {};
    if (name.trim() === '') found.name = t('register.nameBlank');
    const emailProblem = emailMessage(email, t);
    if (emailProblem != null) found.email = emailProblem;
    if (password === '') found.password = t('register.passwordBlank');
    // The rule is stated before submit, so a short password is never sent.
    else if (!long) found.password = '';
    setChecked(found);

    const first = (['name', 'email', 'password'] as const).find((which) => which in found);
    if (first != null) {
      reportRefusal();
      focusChecked({ name: nameField, email: emailField, password: passwordField }[first]);
      return;
    }

    keysStayDown();
    setStatus({ kind: 'submitting' });

    try {
      // Every address gets this same answer, so where it goes next says nothing either.
      await holdRegistration(await api.register(email.trim(), name.trim(), password));
      await sendingSaid();
      setStatus({ kind: 'ready' });
      router.push('/verify-email');
    } catch (error) {
      if (isSignupClosed(error)) {
        await replaceWithClosedSignup();
        return;
      }

      const refusal = registrationRefusal(error, dateLocale());
      setStatus(refusal);
      if (refusal.kind === 'refused') reportRefusal();
    }
  }

  function typed(which: Which, set: (text: string) => void) {
    return (text: string) => {
      set(text);
      setChecked((now) => ({ ...now, [which]: undefined }));
      if (status.kind === 'refused') setStatus({ kind: 'ready' });
    };
  }

  const said = { name: words('name'), email: words('email'), password: words('password') };

  return (
    <StepScreen
      nav={
        <NavBar
          onLeft={() => {
            if (router.canGoBack()) {
              router.back();
              return;
            }
            signInOver(false);
            router.replace('/sign-in');
          }}
          step={[1, 4]}
          testID="register"
        />
      }
      foot={
        <View>
          <PrimaryButton
            label={t('register.submit')}
            busyLabel={t('register.submitting')}
            onPress={() => void submit()}
            busy={busy}
            off={locked}
            testID="register.submit"
          />
          <LegalLinks style={styles.legal} />
        </View>
      }
    >
      <Heading title={t('register.title')} {...(line != null && { intro: line })} />
      {status.kind === 'rateLimited' && (
        <View style={styles.notice}>
          <Notice
            tone="attention"
            mark="!"
            title={t('register.limitedTitle')}
            body={t('register.limitedBody', { time: status.retryAt })}
            answer={status}
          />
        </View>
      )}
      {status.kind === 'failed' && (
        <View style={styles.notice}>
          <Notice
            tone="broken"
            mark={tokens.marks.broken.glyph}
            title={t('register.failedTitle')}
            body={t('register.failedBody')}
            answer={status}
          />
        </View>
      )}
      <AboveKeyboardView style={styles.first}>
        <InsideField
          ref={nameField}
          label={t('register.name')}
          value={name}
          onChangeText={typed('name', setName)}
          state={said.name != null ? 'blank' : 'plain'}
          line={said.name}
          submitting={busy}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailField.current?.focus()}
          autoFocus={!FOCUS_WAITS && opensOnName}
          testID="register.name"
        />
        {said.name != null && <Says words={said.name} attempt={errorAttempt} />}
      </AboveKeyboardView>
      <AboveKeyboardView style={styles.next}>
        <InsideField
          ref={emailField}
          label={t('register.email')}
          value={email}
          onChangeText={typed('email', setEmail)}
          state={said.email != null ? 'blank' : 'plain'}
          line={said.email}
          submitting={busy}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordField.current?.focus()}
          autoFocus={!FOCUS_WAITS && opensOnEmail}
          testID="register.email"
        />
        {said.email != null && <Says words={said.email} attempt={errorAttempt} />}
      </AboveKeyboardView>
      <AboveKeyboardView style={styles.next}>
        <InsideField
          ref={passwordField}
          label={t('register.password')}
          value={password}
          onChangeText={typed('password', setPassword)}
          password
          state={said.password != null ? 'blank' : 'plain'}
          line={
            said.password === ''
              ? t('register.ruleLength', { count: PASSWORD_MINIMUM_LENGTH })
              : said.password
          }
          submitting={busy}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          submitBehavior="submit"
          onSubmitEditing={() => void submit()}
          autoFocus={params.timedOut != null}
          testID="register.password"
        />
        {said.password != null && said.password !== '' ? (
          <Says words={said.password} attempt={errorAttempt} />
        ) : (
          <FieldLine
            words={t('register.ruleLength', { count: PASSWORD_MINIMUM_LENGTH })}
            attempt={errorAttempt}
            tone={long ? 'met' : said.password != null ? 'wrong' : 'unmet'}
          />
        )}
      </AboveKeyboardView>
    </StepScreen>
  );
}

function refusalWords(
  error: RegistrationFieldError | undefined,
  t: (key: string) => string,
): string | null {
  if (error == null) return null;
  if (error === 'breached') return t('register.breached');

  return error.message;
}

const styles = StyleSheet.create({
  legal: { marginTop: tokens.spaceXxs },
  notice: { marginTop: tokens.spaceXl },
  first: { marginTop: tokens.spaceXl },
  next: { marginTop: tokens.spaceXl },
});
