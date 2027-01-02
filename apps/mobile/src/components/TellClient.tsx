import type { Consultation, ConsultationTold, Enquiry, TellWay } from '@soirely/api-client';
import {
  TELL_LANGUAGES,
  type TellDevice,
  type TellLanguage,
  type TellReach,
  consultationDay,
  consultationTimes,
  ownLanguageName,
  tellHref,
  tellLanguage,
  tellMessage,
  tellWays,
} from '@soirely/domain';
import { setStringAsync } from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, QuietButton } from './Buttons.tsx';
import { Chips } from './EnquiryConsultations.tsx';
import { Field } from './Field.tsx';
import { DoneLine, SheetBody } from './FormLayers.tsx';
import { Glyph } from './Glyph.tsx';
import { ReadOut } from './ReadOut.tsx';
import { Text } from './Text.tsx';

function reachOf(enquiry: Enquiry): TellReach {
  return { phone: enquiry.phone?.number ?? null, email: enquiry.email, best: enquiry.bestWay };
}

/** What this device can open: a simulator has neither, so it offers only Copy message. */
function useTellDevice(): TellDevice {
  const [device, setDevice] = useState<TellDevice>({ whatsApp: false, mail: false });

  useEffect(() => {
    let live = true;
    const can = (url: string) => Linking.canOpenURL(url).catch(() => false);
    void Promise.all([can('whatsapp://send'), can('mailto:')]).then(([whatsApp, mail]) => {
      if (live) setDevice({ whatsApp, mail });
    });

    return () => {
      live = false;
    };
  }, []);

  return device;
}

const SAVED_KEY: Record<ConsultationTold, string> = {
  booked: 'enquiries.consultations.booked',
  changed: 'enquiries.consultations.changed',
  cancelled: 'enquiries.consultations.cancelledSaid',
};

export function TellOffer({
  consultation,
  saved,
  client,
  zone,
  onTell,
  onDone,
}: {
  consultation: Consultation;
  saved: ConsultationTold;
  client: string;
  zone: string;
  onTell: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const said = consultation.told ?? saved;

  return (
    <SheetBody
      title={t(SAVED_KEY[saved])}
      close={t('enquiries.tell.close')}
      onClose={onDone}
      closeTestID="tell.offer.close"
    >
      <DoneLine text={t(SAVED_KEY[saved])} />
      <Text
        size={15}
        weight="medium"
        style={[styles.secondary, said === 'cancelled' && styles.struck]}
      >
        {[
          consultationDay(consultation, locale),
          consultationTimes(consultation, zone, locale),
          t(`enquiries.consultations.how.${consultation.how}`),
        ].join(' · ')}
      </Text>
      <Text size={16} weight="semibold">
        {t(`enquiries.tell.offerLine.${said}`, { client })}
      </Text>
      <PrimaryButton
        label={t('enquiries.tell.title', { client })}
        onPress={onTell}
        testID="tell.offer.tell"
      />
      <QuietButton label={t('enquiries.tell.done')} onPress={onDone} testID="tell.offer.done" />
    </SheetBody>
  );
}

export function TellPanel({
  organisationId,
  enquiry,
  consultation,
  organisationName,
  phone,
  onClose,
}: {
  organisationId: string;
  enquiry: Enquiry;
  consultation: Consultation;
  organisationName: string;
  phone: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const now = useServerNow();
  const device = useTellDevice();
  const [language, setLanguage] = useState<TellLanguage>(() => tellLanguage(i18n.language));
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const told = consultation.told;
  const client = enquiry.clientName ?? '';

  if (told == null) return null;

  const reach = reachOf(enquiry);
  const words = tellMessage(consultation, told, client, organisationName, language, now);
  const inLanguage = i18n.getFixedT(language);
  const message = {
    body: inLanguage(words.body, words.values),
    subject: inLanguage(words.subject, words.values),
  };
  const pressed = (way: TellWay) => {
    api
      .tellConsultation(organisationId, enquiry.id, consultation.id, { way, told })
      .catch(() => undefined);
  };
  const press = (way: TellWay) => {
    pressed(way);
    if (way === 'copy') {
      setCopied('no');
      setStringAsync(message.body).then(
        () => setCopied('yes'),
        () => setCopied('failed'),
      );

      return;
    }
    const href = tellHref(way, reach, message);
    if (href != null) Linking.openURL(href).catch(() => undefined);
  };

  return (
    <SheetBody
      title={t('enquiries.tell.title', { client })}
      close={t('enquiries.tell.close')}
      onClose={onClose}
      closeTestID="tell.panel.close"
    >
      <Field label={t('enquiries.tell.language')}>
        <Chips
          items={TELL_LANGUAGES.map((one) => ({ key: one, title: ownLanguageName(one) ?? one }))}
          on={language}
          onPick={(one) => {
            setLanguage(one);
            setCopied('no');
          }}
          testID="tell.language"
        />
      </Field>
      <Field label={t('enquiries.tell.message')}>
        <View style={styles.preview}>
          <Text size={16} weight="medium" selectable testID="tell.message">
            {message.body}
          </Text>
        </View>
      </Field>
      <View style={styles.ways}>
        {tellWays(reach, device).map((way) => (
          <View key={way} style={styles.way}>
            <WayPill
              way={way}
              phone={phone}
              label={t(`enquiries.tell.ways.${way}`)}
              accessibilityLabel={t(`enquiries.tell.waysTo.${way}`, { client })}
              onPress={() => press(way)}
            />
            {way === 'email' && (
              <Text size={14} weight="medium" style={styles.secondary}>
                {t('enquiries.tell.subjectLine', { subject: message.subject })}
              </Text>
            )}
            {way === 'copy' && copied === 'yes' && (
              <ReadOut words={t('enquiries.tell.copied')} style={styles.inline}>
                <Glyph name="tick" size={16} ink={tokens.marks.done.fill} weight={2.6} />
                <Text size={15} weight="semibold">
                  {t('enquiries.tell.copied')}
                </Text>
              </ReadOut>
            )}
            {way === 'copy' && copied === 'failed' && (
              <ReadOut words={t('enquiries.tell.notCopied')} style={styles.inline}>
                <Glyph name="warn" size={16} ink={tokens.colorAttentionText} weight={2.4} />
                <Text size={15} weight="medium" style={[styles.grow, styles.attention]}>
                  {t('enquiries.tell.notCopied')}
                </Text>
              </ReadOut>
            )}
          </View>
        ))}
      </View>
    </SheetBody>
  );
}

function WayPill({
  way,
  phone,
  label,
  accessibilityLabel,
  onPress,
}: {
  way: TellWay;
  phone: boolean;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const leaves = way !== 'copy';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        phone ? styles.pillPhone : styles.pillWide,
        pressed && styles.pressed,
      ]}
      accessibilityRole={leaves ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel}
      testID={`tell.way.${way}`}
    >
      {way === 'copy' && <Glyph name="copy" size={18} ink={tokens.colorInk} weight={2.2} />}
      <Text size={tokens.typeButton.size} weight="semibold">
        {label}
      </Text>
      {leaves && <Outward />}
    </Pressable>
  );
}

function Outward() {
  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke={tokens.colorInkSecondary}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d="M15 3h6v6" />
      <Path d="M10 14 21 3" />
      <Path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  struck: { textDecorationLine: 'line-through' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  preview: {
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  ways: { gap: tokens.spaceMd },
  way: { gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  pillPhone: {
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
  },
  pillWide: { minHeight: tokens.sizeHit, borderRadius: tokens.sizeHit / 2 },
  pressed: { opacity: 0.6 },
});
