import { phoneLengthProblem, refusedPhoneField } from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import type { TextInputInstance, ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Adding } from '../../components/AccountAdd.tsx';
import { discardAsk } from '../../components/AccountName.tsx';
import { focusPicker } from '../../components/CountryPicker.tsx';
import { focusChecked, focusRefused, keysStayDown } from '../../components/Field.tsx';
import { PhoneEntry } from '../../components/PhoneEntry.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { FocusedScreen } from '../../components/Summary.tsx';
import { useLeaveAsk } from '../../components/useLeaveAsk.ts';
import { useFieldRefusal } from '../../kit/fieldRefusal.ts';
import { phoneProblemMessage } from '../../phoneProblem.ts';
import type { NotAdded, NumberDraft } from './AccountModel.ts';

/** The product's AddScreen for a number, where a closed country's refusal takes the help line's place and an unverified number opens to be edited (sc-201615). */
export function AddNumberScreen({
  open,
  startCountry,
  draft,
  startRefused,
  opener,
  onClose,
  onAdd,
}: {
  open: boolean;
  startCountry: string;
  draft: NumberDraft | null;
  startRefused: NotAdded | null;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onAdd: (adding: Adding) => Promise<NotAdded | null>;
}) {
  const { t } = useTranslation();
  const heldNumber = draft?.number ?? '';
  const heldCountry = draft?.country ?? startCountry;
  const edits = draft?.replaces != null;
  const [typed, setTyped] = useState(heldNumber);
  const [country, setCountry] = useState(heldCountry);
  const field = useRef<TextInputInstance>(null);
  const picker = useRef<ViewInstance>(null);
  const [error, setError, errorAttempt] = useFieldRefusal<NotAdded | null>(startRefused);
  const [errorOn, setErrorOn] = useState<'country' | 'number'>('number');
  const [discarding, setDiscarding] = useState(false);
  const [sending, setSending] = useState(false);
  const changed = edits ? typed !== heldNumber || country !== heldCountry : typed.trim() !== '';
  const leaves = useLeaveAsk(open && changed && !sending, () => setDiscarding(true), onClose);

  async function add(): Promise<void> {
    if (sending) return;
    const problem = phoneLengthProblem(typed, country);
    const checked = phoneProblemMessage(problem, country, t);
    if (checked != null) {
      const on = refusedPhoneField(problem) ?? 'number';
      setError({ words: checked, closed: false });
      setErrorOn(on);
      if (on === 'country') focusPicker(picker);
      else focusChecked(field);
      return;
    }
    keysStayDown();
    setSending(true);
    const refused = await onAdd({ typed: typed.trim(), country });
    setSending(false);
    if (refused == null) return;
    setError(refused);
    setErrorOn('number');
    focusRefused(field);
  }

  return (
    <FocusedScreen
      open={open}
      title={t('contacts.addPhone')}
      verb={{
        label: t('account.add'),
        on: true,
        busy: sending,
        busyLabel: t('contacts.adding'),
        onPress: () => void add(),
        testID: 'account.phone.add.submit',
      }}
      waits={sending}
      onCancel={() => leaves.leave()}
      cancelTestID="account.phone.add.cancel"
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
        'account.phone.add',
        t,
      )}
      testID="account.phone.add.screen"
    >
      <PhoneEntry
        ref={field}
        label={t('contacts.phoneLabel')}
        help={error?.closed ? '' : t('contacts.phoneHelp')}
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
        onNumber={(text) => {
          setTyped(text);
          if (error != null) setError(null);
        }}
        onSubmit={() => void add()}
        testID="account.phone.add"
      />
    </FocusedScreen>
  );
}
