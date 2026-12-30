import { GOOGLE_MAPS_CREDIT } from '@soirely/domain';
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { SvgXml } from 'react-native-svg';

import { fieldListed, fieldUnlisted, holdPicks, picksHeld } from '../../components/focusedField.ts';
import { GOOGLE_MAPS_LOGO } from '../../components/googleMapsLogo.ts';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { suggestionsFor } from '../events/EventsModel.ts';
import type { Suggestion } from '../events/EventsSample.ts';
import { useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { HelpLine } from '../writeToGuests/WriteParts.tsx';
import { Group, PartCard, TypedField } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { onOneLine } from './partLines.ts';
import { ZoneOffer } from './PartNotice.tsx';
import type { Draft } from './partRules.ts';

const ID = 'demo.editPart.venue';

export interface Places {
  find: (typed: string) => readonly Suggestion[];
  /** What choosing one fills in. */
  fills: (one: Suggestion) => Pick<Draft, 'address'> & Partial<Pick<Draft, 'venue'>>;
}

const BY_NAME: Places = {
  find: suggestionsFor,
  fills: ({ name, address }) => ({ venue: name, address }),
};

export function VenueForm({
  event,
  draft,
  onDraft,
  errorAt,
  hold,
  sent,
  show,
  speech,
  down = false,
  offers = null,
  places = BY_NAME,
  heading,
}: FormProps & {
  /** The address lookup gives no answer. */
  down?: boolean | undefined;
  /** The zone of a venue just chosen, where the event is in another. */
  offers?: string | null | undefined;
  places?: Places;
  heading?: ReactNode;
}) {
  const { t } = speech;
  const { address, zone } = draft;
  const [chosen, setChosen] = useState(address === (event.venue?.address ?? '') || offers != null);
  const [offered, setOffered] = useState(offers);
  const asked = offered === zone ? null : offered;
  const field = useRef<TextInputInstance>(null);
  const offer = useRef<ViewInstance>(null);
  const found = useMemo(
    () => (chosen || down || hold !== 'none' ? [] : places.find(address)),
    [chosen, down, hold, address, places],
  );
  const below =
    found.length > 0 ? t('eventForm.venueSuggestionsBelow', { count: found.length }) : null;
  const lookedUp = down && address.trim().length >= 3;
  const missing = lookedUp ? t('eventForm.venueLookupDown') : null;
  const first = useRef<ViewInstance>(null);
  const listed = useRef(false);
  useReadOut(below);
  useReadOut(missing);
  useLayoutEffect(() => {
    const fresh = !listed.current;
    listed.current = found.length > 0;
    const box = field.current;
    if (!listed.current) {
      if (!fresh && box?.isFocused() === true) fieldUnlisted();
      return;
    }
    holdPicks();
    if (box?.isFocused() === true) fieldListed(box, first.current, fresh);
  }, [found]);

  /** What was pressed is gone, so a screen reader goes on from the address. */
  const toAddress = () => setTimeout(() => moveScreenReaderFocus(field.current), SHOWN_MS);
  const choose = (one: Suggestion) => {
    if (picksHeld()) return;
    onDraft(places.fills(one));
    setChosen(true);
    putKeysAway();
    if (one.timeZone === zone) {
      toAddress();
      return;
    }
    setOffered(one.timeZone);
    setTimeout(() => show(offer.current), SHOWN_MS);
  };
  const shared = { sent, hold, speech };

  return (
    <PartCard heading={heading} testID={ID}>
      <Group>
        <TypedField
          {...shared}
          field="venue"
          first
          label={t('eventForm.venueName')}
          value={draft.venue}
          onChange={(typed) => onDraft({ venue: onOneLine(typed) })}
          error={errorAt('venue')}
          grows
          autoCorrect={false}
          returnKeyType="next"
          onSubmitEditing={() => field.current?.focus()}
          submitBehavior="submit"
          testID={`${ID}.name`}
        />
      </Group>
      <Group>
        <TypedField
          {...shared}
          field="address"
          fieldRef={field}
          label={t('eventForm.venueAddress')}
          value={address}
          onChange={(typed) => {
            onDraft({ address: onOneLine(typed) });
            setChosen(false);
            setOffered(null);
          }}
          error={errorAt('address')}
          help={
            missing != null ? (
              <HelpLine words={missing} glyph="warn" testID={`${ID}.down`} />
            ) : below != null ? (
              <HelpLine words={below} testID={`${ID}.below`} />
            ) : asked != null ? undefined : (
              t('eventForm.venueAddressHint')
            )
          }
          grows
          autoCorrect={false}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          testID={`${ID}.address`}
        />
        {found.length > 0 && <Suggestions found={found} first={first} onChoose={choose} />}
        {asked != null && (
          <View ref={offer} collapsable={false} style={styles.offer}>
            <ZoneOffer
              venue={asked}
              zone={zone}
              off={hold !== 'none'}
              onUse={() => {
                onDraft({ zone: asked });
                setOffered(null);
                toAddress();
              }}
              onKeep={() => {
                setOffered(null);
                toAddress();
              }}
              speech={speech}
              testID={`${ID}.zone`}
            />
          </View>
        )}
      </Group>
      <Group>
        <TypedField
          {...shared}
          field="note"
          label={t('eventForm.arrivalNote')}
          value={draft.note}
          onChange={(note) => onDraft({ note })}
          error={errorAt('note')}
          help={t('eventForm.arrivalNoteHint')}
          multiline
          testID={`${ID}.note`}
        />
      </Group>
    </PartCard>
  );
}

const SHOWN_MS = 80;

function Suggestions({
  found,
  first,
  onChoose,
}: {
  found: readonly Suggestion[];
  first: { current: ViewInstance | null };
  onChoose: (one: Suggestion) => void;
}) {
  const mark = useMarkSize(20);

  return (
    <View>
      {found.map((one, at) => (
        <View key={one.name} ref={at === 0 ? first : undefined} collapsable={false}>
          <Pressable
            onPress={() => onChoose(one)}
            style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${one.name}, ${one.address}`}
            testID={`${ID}.suggestion.${at}`}
          >
            <KitMark name="pin" size={mark} ink={tokens.colorInkSecondary} weight={2} />
            <View style={styles.said}>
              <Wording size={17}>{one.name}</Wording>
              <Wording size={13} line={1.4} ink={tokens.colorInkSecondary}>
                {one.address}
              </Wording>
            </View>
          </Pressable>
          <View style={styles.hair} />
        </View>
      ))}
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={GOOGLE_MAPS_CREDIT.name}
        style={styles.credit}
        testID={`${ID}.credit`}
      >
        <SvgXml
          xml={GOOGLE_MAPS_LOGO}
          width={GOOGLE_MAPS_CREDIT.width}
          height={GOOGLE_MAPS_CREDIT.height}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  suggestion: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  said: { flex: 1, minWidth: 0, gap: 2 },
  offer: { paddingTop: 4 },
  hair: { height: 1, backgroundColor: LOOK.hair },
  credit: { alignSelf: 'flex-end', paddingTop: 8 },
});
