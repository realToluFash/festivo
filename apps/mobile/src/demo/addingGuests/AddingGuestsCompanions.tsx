import { StyleSheet } from 'react-native';

import { FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import { LinkButton } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

export function CompanionsCard({ onAdd }: { onAdd: () => void }) {
  const { t } = useSpeech();

  return (
    <PlainCard>
      <FormHeading glyph="users" title={t('guestList.companionsTitle')} />
      <LinkButton
        label={t('guestList.addCompanion')}
        glyph="plus"
        style={styles.add}
        onPress={onAdd}
        testID="demo.addingGuests.form.companions.add"
      />
    </PlainCard>
  );
}

const styles = StyleSheet.create({
  add: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 6 },
});
