import {
  ApiError,
  type GuestDetails,
  type TaggedGuest,
  WHATSAPP_CONSENT_HOWS,
} from '@soirely/api-client';
import { formatPhone } from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import {
  AGREE_START,
  agreementNotSaved,
  howMissing,
  saveAgreement,
} from '../kit/whatsAppConsent.ts';
import { tokens } from '../theme/tokens.ts';
import { AlertLine } from './AlertLine.tsx';
import { Glyph } from './Glyph.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { FocusedScreen } from './SummaryOverlays.tsx';
import { Text } from './Text.tsx';

/** sc-3950: Cancel · Agreed to WhatsApp · Save; How? starts empty and nothing is recorded until Save. */
export function AgreeWhatsApp({
  open,
  guest,
  eventId,
  opener,
  onClose,
  onGone,
  onSaved,
}: {
  open: boolean;
  guest: GuestDetails;
  eventId: string;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  /** The guest is gone, or their number stopped WhatsApp since the page was read. */
  onGone: () => void;
  onSaved: (tagged: TaggedGuest) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(AGREE_START);
  const [sending, setSending] = useState(false);
  const firstHow = useRef<ViewInstance>(null);
  const missing = howMissing(form);
  const problem = missing ? t('guestList.whatsAppChooseHow') : undefined;

  async function save() {
    const { form: next, send } = saveAgreement(form);
    setForm(next);
    if (send == null) {
      setTimeout(() => moveScreenReaderFocus(firstHow.current), 300);
      return;
    }
    setSending(true);
    try {
      onSaved(await api.recordWhatsAppConsent(eventId, guest.id, send));
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.is('whatsapp_opted_out')))
        onGone();
      else setForm((was) => agreementNotSaved(was));
    } finally {
      setSending(false);
    }
  }

  return (
    <FocusedScreen
      open={open}
      title={t('guestList.whatsAppAgreedTitle')}
      verb={{
        label: t('guestList.save'),
        on: !sending,
        onPress: () => void save(),
        testID: 'guest.whatsApp.save',
      }}
      waits={sending}
      onCancel={onClose}
      cancelTestID="guest.whatsApp.cancel"
      opener={opener}
      gap={18}
      testID="guest.whatsApp"
    >
      {form.notSaved && <AlertLine text={t('guestList.notSaved')} />}
      <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
        {t('guestList.whatsAppFor', {
          name: guest.fullName,
          number: guest.mobile == null ? '' : formatPhone(guest.mobile),
        })}
      </Text>
      <View style={styles.tight} accessibilityRole="radiogroup">
        <Text size={15} weight="bold" accessibilityRole="header">
          {t('guestList.whatsAppHow')}
        </Text>
        <View style={styles.chips}>
          {WHATSAPP_CONSENT_HOWS.map((one, at) => {
            const on = form.how === one;
            const word = t(`guestList.whatsAppHowChip.${one}`);

            return (
              <Pressable
                key={one}
                ref={at === 0 ? firstHow : undefined}
                onPress={() => setForm((was) => ({ ...was, how: one }))}
                style={({ pressed }) => [
                  styles.chip,
                  on && styles.chipOn,
                  missing && styles.wrong,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={word}
                accessibilityHint={at === 0 ? problem : undefined}
                aria-invalid={missing}
                testID={`guest.whatsApp.how.${one}`}
              >
                {on && <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />}
                <Text
                  size={15}
                  weight="semibold"
                  accessible={false}
                  style={on ? styles.accent : undefined}
                >
                  {word}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {problem != null && <AlertLine text={problem} />}
      </View>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  lines: { lineHeight: 15 * 1.45 },
  tight: { gap: 6 },
  wrong: { borderWidth: 1.5, borderColor: tokens.colorBroken },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
  },
  chipOn: { borderColor: tokens.colorAccentTint, backgroundColor: tokens.colorAccentTint },
});
