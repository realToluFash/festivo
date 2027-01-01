import { backToField } from '../../components/backToField.ts';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { discardLine, formSays } from '../addGuest/guestFormWords.ts';
import type { GuestForm } from '../addGuest/useGuestForm.ts';
import { Ask } from './AddingGuestsAsk.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const ASK = 'demo.addingGuests.form.ask';

/** What the form asks before it adds a name already on the list, loses what is typed, or leaves a save nobody has confirmed. */
export function FormAsk({
  form,
  over,
  onFrom,
}: {
  form: GuestForm;
  over: 'duplicate' | 'discard' | 'leaving' | 'companionDiscard';
  onFrom: (from: ScreenReaderTarget | null) => void;
}) {
  const { t } = useSpeech();
  const width = useShellLayout() === 'phone' ? 313 : 360;
  const { draft, companion } = form;
  const name = draft.fullName.trim();

  if (over === 'duplicate')
    return (
      <Ask
        title={t('guestList.duplicate', { name })}
        line={t('guestList.duplicateLine')}
        keep={{
          label: t('guestList.changeName'),
          onPress: () => {
            onFrom(form.marked.refs.fullName.current);
            form.close();
            backToField(form.marked.refs.fullName);
          },
          testID: `${ASK}.change`,
        }}
        other={{
          label: t('guestList.addAnyway'),
          onPress: form.addAnyway,
          testID: `${ASK}.anyway`,
        }}
        width={width}
        testID={ASK}
      />
    );
  if (over === 'leaving')
    return (
      <Ask
        title={formSays(t, 'leaveTitle')}
        line={formSays(t, 'leaveLine', { name })}
        keep={{ label: formSays(t, 'stay'), onPress: form.close, testID: `${ASK}.stay` }}
        other={{ label: formSays(t, 'leave'), onPress: form.leave, testID: `${ASK}.leave` }}
        width={width}
        testID={ASK}
      />
    );

  return (
    <Ask
      title={t('guestList.discardTitle')}
      line={discardLine(t, over === 'discard' ? name : (companion?.first.name ?? ''))}
      keep={{ label: t('guestList.keepEditing'), onPress: form.close, testID: `${ASK}.keep` }}
      other={{
        label: t('guestList.discard'),
        onPress: over === 'discard' ? form.leave : form.dropCompanion,
        testID: `${ASK}.discard`,
      }}
      width={width}
      testID={ASK}
    />
  );
}
