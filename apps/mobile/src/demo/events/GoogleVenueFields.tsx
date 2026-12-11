import { type RefObject } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../components/AccountCard.tsx';
import { AlertLine } from '../../components/AlertLine.tsx';
import { EventField, Hint, type Suggested } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { Row, RowList, RowRule, TextAction } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  GOOGLE_MAPS_CLEAR,
  GOOGLE_MAPS_LOGO_HEIGHT,
  GOOGLE_MAPS_NAME,
  logoWidth,
} from './googleMapsCredit.ts';
import { GOOGLE_MAPS_LOGO } from './googleMapsLogo.ts';

/** sc-141232: the product's venue fields as they are, with Google's logo where sc-80918's two links were; the developer moves only the credit. */
export function GoogleVenueFields({
  name,
  address,
  onName,
  onAddress,
  suggestions,
  onSuggestion,
  down,
  offer = null,
  nameError = null,
  addressError = null,
  nameRef,
  addressRef,
  autoFocus = false,
  off = false,
  testID,
}: {
  name: string;
  address: string;
  onName: (name: string) => void;
  onAddress: (address: string) => void;
  suggestions: readonly Suggested[];
  onSuggestion: (key: string) => void;
  down: boolean;
  offer?: { zone: string; keep: string; onUse: () => void; onKeep: () => void } | null;
  nameError?: string | null;
  addressError?: string | null;
  nameRef?: RefObject<TextInputInstance | null>;
  addressRef?: RefObject<TextInputInstance | null>;
  autoFocus?: boolean;
  off?: boolean;
  testID: string;
}) {
  const { t } = useTranslation();
  const optional = t('eventForm.optional');
  const below =
    suggestions.length > 0
      ? t('eventForm.venueSuggestionsBelow', { count: suggestions.length })
      : null;

  return (
    <>
      <EventField label={t('eventForm.venueName')} optional error={nameError}>
        <BoxField
          ref={nameRef}
          value={name}
          wrong={nameError != null}
          editable={!off}
          onChangeText={onName}
          autoCorrect={false}
          returnKeyType="next"
          onSubmitEditing={() => addressRef?.current?.focus()}
          accessibilityLabel={`${t('eventForm.venueName')} · ${optional}`}
          testID={`${testID}.name`}
        />
      </EventField>
      <EventField
        label={t('eventForm.venueAddress')}
        optional
        error={addressError}
        help={down || below != null || offer != null ? undefined : t('eventForm.venueAddressHint')}
      >
        <BoxField
          ref={addressRef}
          value={address}
          wrong={addressError != null}
          editable={!off}
          autoFocus={autoFocus}
          onChangeText={onAddress}
          autoCorrect={false}
          accessibilityLabel={`${t('eventForm.venueAddress')} · ${optional}`}
          testID={`${testID}.address`}
        />
      </EventField>
      {down && <AlertLine text={t('eventForm.venueLookupDown')} />}
      {below != null && (
        <>
          <Hint words={below} />
          <RowList
            items={suggestions.map((one) => ({
              key: one.key,
              inset: 40,
              row: (
                <Row
                  title={one.title}
                  line={one.line}
                  lead={<LineIcon name="pin" />}
                  onPress={() => onSuggestion(one.key)}
                  testID={`${testID}.suggestion.${one.title}`}
                />
              ),
            }))}
          />
          <GoogleMapsCredit testID={`${testID}.credit`} />
        </>
      )}
      {offer != null && (
        <EventNotice
          tone="quiet"
          words={t('eventForm.venueZoneOffer', { zone: offer.zone })}
          actions={
            <View style={styles.offer}>
              <TextAction
                label={t('eventForm.venueZoneUse', { zone: offer.zone })}
                onPress={offer.onUse}
                testID={`${testID}.useZone`}
              />
              <TextAction
                label={t('eventForm.venueZoneKeep', { zone: offer.keep })}
                onPress={offer.onKeep}
                testID={`${testID}.keepZone`}
              />
            </View>
          }
        />
      )}
    </>
  );
}

/** Google's logo under the last suggestion, neither a link nor a suggestion: a tap on it does nothing, and a screen reader reads Google Maps. */
export function GoogleMapsCredit({ testID }: { testID: string }) {
  return (
    <>
      <RowRule inset={40} />
      <View style={styles.credit} testID={testID}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={GOOGLE_MAPS_NAME}
          testID={`${testID}.logo`}
        >
          <SvgXml
            xml={GOOGLE_MAPS_LOGO}
            width={logoWidth(GOOGLE_MAPS_LOGO_HEIGHT)}
            height={GOOGLE_MAPS_LOGO_HEIGHT}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  offer: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxl },
  credit: {
    flexDirection: 'row',
    paddingLeft: 40,
    paddingTop: GOOGLE_MAPS_CLEAR.top,
    paddingBottom: GOOGLE_MAPS_CLEAR.bottom,
  },
});
