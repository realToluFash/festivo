import type { EnquiryPerson, EventEnquiry } from '@soirely/api-client';
import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../api.ts';
import {
  type FilledFromEnquiry,
  type LeadShown,
  fromEnquiryRow,
  leadChosen,
  leadRemoved,
} from '../kit/enquiryEvent.ts';
import { tokens } from '../theme/tokens.ts';
import { Choices } from './EventEdits.tsx';
import { EventNotice } from './EventNotice.tsx';
import { Legend, SheetBody, SheetLayer } from './FormLayers.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

export interface EnquiryParts {
  notice: ReactNode;
  lead: ReactNode;
  over: { layer: ReactNode; onClose: () => void } | null;
  currencyHelp: string | null;
  leadShown: LeadShown | null;
}

const NOTHING: EnquiryParts = {
  notice: null,
  lead: null,
  over: null,
  currencyHelp: null,
  leadShown: null,
};

/** What New event adds when Create event fills it from an enquiry (sc-31232); nothing at all without one. */
export function useFromEnquiry(
  from: FilledFromEnquiry | null,
  { busy, currency, organisationId }: { busy: boolean; currency: string; organisationId: string },
): EnquiryParts {
  const { t } = useTranslation();
  const [lead, setLead] = useState<LeadShown | null>(from?.lead ?? null);
  const [picking, setPicking] = useState(false);
  const [leads, setLeads] = useState<readonly EnquiryPerson[]>([]);
  const [focusing, setFocusing] = useState<{ on: 'who' | 'choose'; n: number } | null>(null);
  const who = useRef<ViewInstance>(null);
  const choose = useRef<ViewInstance>(null);

  useEffect(() => {
    if (focusing == null) return undefined;
    const later = setTimeout(
      () => moveScreenReaderFocus((focusing.on === 'who' ? who : choose).current),
      SETTLED_MS,
    );

    return () => clearTimeout(later);
  }, [focusing]);

  if (from == null) return NOTHING;

  const settle = (next: LeadShown) => {
    setLead(next);
    setFocusing((was) => ({ on: next.chosen == null ? 'choose' : 'who', n: (was?.n ?? 0) + 1 }));
  };
  const close = () => setPicking(false);
  const pick = () => {
    if (busy) return;
    setPicking(true);
    api.enquiryLeads(organisationId).then(setLeads, () => undefined);
  };
  const shown = lead?.chosen?.name ?? t('enquiries.event.noLead');

  return {
    notice: (
      <EventNotice tone="quiet" words={t('enquiries.event.filled', { client: from.client })} />
    ),
    lead: lead != null && (
      <View style={styles.part} testID="eventForm.lead">
        <Legend text={t('enquiries.event.lead')} />
        <View style={styles.lines}>
          <View
            ref={who}
            accessible
            accessibilityLabel={t('enquiries.event.leadLabel', { member: shown })}
          >
            <Text size={16} weight="semibold" accessible={false}>
              {shown}
            </Text>
          </View>
          <Text size={14.5} weight="medium" wholeLines={1.4} style={styles.secondary}>
            {lead.chosen == null
              ? t('enquiries.event.notGiven', { member: lead.was })
              : t('enquiries.event.leadLine')}
          </Text>
        </View>
        <View style={styles.actions}>
          {lead.chosen == null ? (
            <TextAction
              ref={choose}
              label={t('enquiries.event.chooseLead')}
              off={busy}
              onPress={pick}
              testID="eventForm.lead.choose"
            />
          ) : (
            <>
              <TextAction
                label={t('enquiries.event.change')}
                off={busy}
                onPress={pick}
                testID="eventForm.lead.change"
              />
              <TextAction
                label={t('enquiries.event.remove')}
                off={busy}
                onPress={() => settle(leadRemoved(lead))}
                testID="eventForm.lead.remove"
              />
            </>
          )}
        </View>
      </View>
    ),
    over:
      picking && lead != null
        ? {
            layer: (
              <SheetLayer onClose={close} label={t('eventEdit.cancel')}>
                <SheetBody
                  title={t('enquiries.event.chooseLead')}
                  close={t('eventEdit.cancel')}
                  onClose={close}
                  closeTestID="eventForm.lead.close"
                >
                  <Choices
                    items={leads.map((person) => ({
                      key: person.membershipId,
                      title: person.name,
                    }))}
                    on={lead.chosen?.membershipId ?? null}
                    onPick={(membershipId) => {
                      const person = leads.find((one) => one.membershipId === membershipId);
                      close();
                      if (person != null) settle(leadChosen(person));
                    }}
                    testID="eventForm.lead.member"
                  />
                </SheetBody>
              </SheetLayer>
            ),
            onClose: close,
          }
        : null,
    currencyHelp:
      from.currencyFrom === 'budget' && currency === from.typed.currency
        ? t('enquiries.event.fromBudget')
        : null,
    leadShown: lead,
  };
}

/** The enquiry an event was made from, or null: none, or not one this person sees. */
export function useEventEnquiry(eventId: string): EventEnquiry | null {
  const [held, setHeld] = useState<{ eventId: string; from: EventEnquiry | null } | null>(null);

  useEffect(() => {
    let live = true;
    api.eventEnquiry(eventId).then(
      (from) => live && setHeld({ eventId, from }),
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, [eventId]);

  return held?.eventId === eventId ? held.from : null;
}

/** Details, last: the way back to the enquiry the event was made from. */
export function FromEnquiryLine({ from }: { from: EventEnquiry | null }) {
  const { t } = useTranslation();
  const row = fromEnquiryRow(from);
  if (row == null) return null;

  return (
    <TextAction
      label={t('enquiries.event.fromEnquiry', { client: row.client })}
      glyph="link"
      wraps
      onPress={() => router.push(row.href as Href)}
      testID="events.details.fromEnquiry"
    />
  );
}

const styles = StyleSheet.create({
  part: { gap: tokens.spaceLg },
  lines: { gap: tokens.spaceXxs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXl },
  secondary: { color: tokens.colorInkSecondary },
});
