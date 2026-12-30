import { type RefObject, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Heading } from '../coverEditor/CoverBehind.tsx';
import { ZoneGroup } from '../editPart/DatesForm.tsx';
import {
  Group,
  LabelRow,
  PartCard,
  requiredWord,
  sentTo,
  useSentToBox,
} from '../editPart/PartFields.tsx';
import type { FormProps } from '../editPart/partForm.ts';
import { currenciesFound, typeWords } from '../editPart/partLines.ts';
import type { Field } from '../editPart/partRules.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { PickBox } from '../replyBy/PickBox.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { ErrorLine, HelpLine, LinkButton } from '../writeToGuests/WriteParts.tsx';

export type Opens = (from: RefObject<ViewInstance | null>) => void;

function ListField({
  field,
  label,
  hint,
  shown,
  help,
  onOpen,
  errorAt,
  hold,
  sent,
  show,
  speech,
  testID,
}: Pick<FormProps, 'errorAt' | 'hold' | 'sent' | 'show' | 'speech'> & {
  field: Field;
  label: string;
  hint: string;
  shown: string | null;
  help?: string | undefined;
  onOpen: Opens;
  testID: string;
}) {
  const box = useRef<ViewInstance>(null);
  const error = errorAt(field);
  useSentToBox(sentTo(sent, field), box, show);

  return (
    <Group>
      <LabelRow label={label} required speech={speech} />
      <PickBox
        ref={box}
        says={`${label}, ${requiredWord(speech)}, ${shown ?? speech.t('eventForm.notChosen')}`}
        shown={shown}
        hint={hint}
        glyph="down"
        error={error}
        off={hold !== 'none'}
        greys={hold === 'held'}
        onPress={() => onOpen(box)}
        testID={testID}
      />
      {error != null ? (
        <ErrorLine words={error} testID={`${testID}.error`} />
      ) : (
        help != null && <HelpLine words={help} />
      )}
    </Group>
  );
}

type FieldProps = FormProps & { onOpen: Opens; testID: string };

export function TypeField({ draft, ...props }: FieldProps) {
  const { t } = props.speech;

  return (
    <ListField
      {...props}
      field="type"
      label={t('eventForm.type')}
      hint={t('eventForm.typePlaceholder')}
      shown={draft.type === '' ? null : typeWords(props.speech, draft.type)}
    />
  );
}

/** The currency's own name in the reader's language, as its list has it. */
function currencyShown(speech: Speech, code: string): string | null {
  if (code === '') return null;

  return currenciesFound(speech, code, '').shown.find((one) => one.code === code)?.name ?? code;
}

export function ZoneCard({
  form,
  filledFrom,
  onZone,
  onCurrency,
  testID,
}: {
  form: FormProps;
  /** Where the currency came from, for as long as it is that one. */
  filledFrom: string | undefined;
  onZone: Opens;
  onCurrency: Opens;
  testID: string;
}) {
  const { t } = form.speech;
  const zone = useRef<ViewInstance>(null);

  return (
    <PartCard
      heading={<Heading glyph="globe" title={t('eventForm.zoneHeading')} />}
      testID={testID}
    >
      <ZoneGroup {...form} ref={zone} onPress={() => onZone(zone)} testID={testID} />
      <ListField
        {...form}
        field="currency"
        label={t('eventForm.currency')}
        hint={t('eventForm.currency')}
        shown={currencyShown(form.speech, form.draft.currency)}
        help={filledFrom}
        onOpen={onCurrency}
        testID={`${testID}.currency`}
      />
    </PartCard>
  );
}

export interface Lead {
  name: string | null;
  /** Who it was before it was removed. */
  was: string;
}

/** Only on an event made from an enquiry, which somebody was looking after. */
export function LeadCard({
  lead,
  removals,
  hold,
  onChoose,
  onRemove,
  speech,
  testID,
}: Pick<FormProps, 'hold' | 'speech'> & {
  lead: Lead;
  /** Counts each press of Remove, which goes with it: the screen reader is left on what the card now says. */
  removals: number;
  onChoose: Opens;
  onRemove: () => void;
  testID: string;
}) {
  const { t } = speech;
  const stacked = useStacked();
  const who = useRef<ViewInstance>(null);
  const choose = useRef<ViewInstance>(null);
  const off = hold !== 'none';
  const named = lead.name ?? t('enquiries.event.noLead');
  useEffect(() => {
    if (removals === 0) return undefined;
    const settled = setTimeout(() => moveScreenReaderFocus(who.current), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [removals]);
  const chooses = lead.name == null ? 'chooseLead' : 'change';

  return (
    <PartCard
      heading={<Heading glyph="person" title={t('enquiries.event.lead')} />}
      testID={testID}
    >
      <HelpLine
        words={
          lead.name == null
            ? t('enquiries.event.notGiven', { member: lead.was })
            : t('enquiries.event.leadLine')
        }
      />
      <View style={[styles.lead, stacked && styles.leadStacked]}>
        <View
          ref={who}
          accessible
          accessibilityLabel={t('enquiries.event.leadLabel', { member: named })}
          style={!stacked && styles.grow}
        >
          <Wording size={15} weight="semibold">
            {named}
          </Wording>
        </View>
        <LinkButton
          ref={choose}
          label={t(`enquiries.event.${chooses}`)}
          off={off}
          onPress={() => onChoose(choose)}
          testID={`${testID}.${chooses}`}
        />
        {lead.name != null && (
          <LinkButton
            label={t('enquiries.event.remove')}
            off={off}
            onPress={onRemove}
            testID={`${testID}.remove`}
          />
        )}
      </View>
    </PartCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  lead: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 8,
  },
  leadStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
});
