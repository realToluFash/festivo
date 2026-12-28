import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { phoneLengthProblem, refusedPhoneField } from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import type { TextInputInstance, ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  type ContactKind,
  KIND_KEYS,
  type NotAdded,
  type NumberDraft,
} from '../kit/accountPage.ts';
import { emailMessage } from '../kit/formChecks.ts';
import { untilAnswered } from '../kit/untilAnswered.ts';
import { phoneProblemMessage } from '../phoneProblem.ts';
import { discardAsk } from './AccountName.tsx';
import { focusPicker } from './CountryPicker.tsx';
import { Field, focusChecked, focusRefused, keysStayDown, TextField } from './Field.tsx';
import { PhoneEntry } from './PhoneEntry.tsx';
import { onceSendingSaid } from './ReadOut.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { FocusedScreen } from './Summary.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';

/** What is added: the address, or the country and the number as typed. */
export interface Adding {
  typed: string;
  country: string;
}

/** Adding an address or a number; it joins unverified. `onAdd` resolves to why it was refused, or null once added. */
export function AddScreen({
  kind,
  open,
  startCountry,
  draft = null,
  startRefused = null,
  opener,
  onClose,
  onAdd,
}: {
  kind: ContactKind;
  open: boolean;
  startCountry: string;
  /** The number it opens holding, such as an unverified one to edit (sc-201615). */
  draft?: NumberDraft | null;
  startRefused?: NotAdded | null;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  /** `sendingSaid` is awaited before the added address closes the screen (sc-166076). */
  onAdd: (adding: Adding, sendingSaid: () => Promise<void>) => Promise<NotAdded | null>;
}) {
  const { t } = useTranslation();
  const keys = KIND_KEYS[kind];
  const email = kind === 'email';
  const heldNumber = draft?.number ?? '';
  const heldCountry = draft?.country ?? startCountry;
  const [typed, setTyped] = useState(heldNumber);
  const field = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);
  const [country, setCountry] = useState(heldCountry);
  const [error, setError, errorAttempt] = useFieldRefusal<NotAdded | null>(startRefused);
  const [errorOn, setErrorOn] = useState<'country' | 'number'>('number');
  const [discarding, setDiscarding] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendOnce] = useState(untilAnswered);
  const changed =
    draft?.replaces == null ? typed.trim() !== '' : typed !== heldNumber || country !== heldCountry;
  const leaves = useLeaveAsk(open && changed && !sending, () => setDiscarding(true), onClose);

  function typing(text: string): void {
    setTyped(text);
    if (error != null) setError(null);
  }

  function check(): string | null {
    if (email) return emailMessage(typed, t);

    return phoneProblemMessage(phoneLengthProblem(typed, country), country, t);
  }

  const add = (sendingSaid: () => Promise<void>) => sendOnce(() => send(sendingSaid));

  async function send(sendingSaid: () => Promise<void>): Promise<void> {
    if (sending || !open) return;
    const checked = check();
    if (checked != null) {
      const on = email
        ? 'number'
        : (refusedPhoneField(phoneLengthProblem(typed, country)) ?? 'number');
      setError({ words: checked, closed: false });
      setErrorOn(on);
      if (on === 'country') focusPicker(picker);
      else focusChecked(field);
      return;
    }
    keysStayDown();
    setSending(true);
    const refused = await onAdd({ typed: typed.trim(), country }, sendingSaid);
    setSending(false);
    if (refused == null) return;
    setError(refused);
    setErrorOn('number');
    focusRefused(field);
  }

  return (
    <FocusedScreen
      open={open}
      title={t(keys.add)}
      verb={{
        label: t('account.add'),
        on: true,
        busy: sending,
        busyLabel: t('contacts.adding'),
        onPress: (sendingSaid) => void add(sendingSaid),
        testID: `account.${kind}.add.submit`,
      }}
      waits={sending}
      onCancel={() => leaves.leave()}
      cancelTestID={`account.${kind}.add.cancel`}
      opener={opener}
      ask={discardAsk(
        discarding,
        t('account.nothingAdded'),
        {
          keep: () => {
            setDiscarding(false);
            leaves.keep();
          },
          discard: () => {
            setDiscarding(false);
            leaves.discard();
          },
        },
        `account.${kind}.add`,
        t,
      )}
      testID={`account.${kind}.add.screen`}
    >
      {email ? (
        <Field
          label={t(keys.label)}
          error={error?.words}
          errorAttempt={errorAttempt}
          help={t(keys.help)}
        >
          <TextField
            ref={field}
            wrong={error != null}
            submitting={sending}
            autoFocus
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="done"
            onChangeText={typing}
            onSubmitEditing={() => void add(() => onceSendingSaid(t('contacts.adding')))}
            submitBehavior="submit"
            accessibilityLabel={t(keys.label)}
            testID="account.email.add.field"
          />
        </Field>
      ) : (
        <PhoneEntry
          ref={field}
          label={t(keys.label)}
          help={error?.closed === true ? '' : t(keys.help)}
          country={country}
          number={typed}
          error={error?.words}
          errorAttempt={errorAttempt}
          errorOn={errorOn}
          submitting={sending}
          opensFocused
          pickerRef={picker}
          onCountry={(code) => {
            setCountry(code);
            setError(null);
          }}
          onNumber={typing}
          onSubmit={() => void add(() => onceSendingSaid(t('contacts.adding')))}
          testID="account.phone.add"
        />
      )}
    </FocusedScreen>
  );
}
