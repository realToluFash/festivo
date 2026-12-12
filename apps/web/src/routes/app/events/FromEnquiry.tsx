import type { Enquiry, EnquiryPerson, EventEnquiry } from '@soirely/api-client';
import {
  CURRENCY_CODES,
  type EventFromEnquiry,
  eventFromEnquiry,
  isEventType,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { FormBlock, Select } from '../../../components/EventFormParts.tsx';
import { Lead, Quiet } from '../../../components/EventPageParts.tsx';
import { Chevron, RowWords } from '../../../components/SettingsParts.tsx';
import { enquiryPath } from '../enquiries/enquiryWords.ts';
import { typeLabel } from './eventTypes.ts';
import '../enquiries/enquiryEvent.css';

export function newEventFrom(enquiryId: string): string {
  return `/app/events/new?enquiry=${encodeURIComponent(enquiryId)}`;
}

/** New event's fields as the enquiry fills them, in the shown language, from the currencies New event offers. */
export function filledFrom(
  enquiry: Enquiry,
  organisationCurrency: string,
  t: TFunction,
): EventFromEnquiry {
  const type = enquiry.eventType;

  return eventFromEnquiry(
    {
      clientName: enquiry.clientName ?? '',
      eventType: type != null && isEventType(type) ? type : null,
      date: enquiry.date,
      where: enquiry.where,
      budget: enquiry.budget,
      proposedLead: enquiry.proposedLead,
    },
    (one) => typeLabel(one, t),
    CURRENCY_CODES,
    organisationCurrency,
  );
}

export function FilledNotice({ client }: { client: string }) {
  const { t } = useTranslation();

  return <Quiet>{t('enquiryEvent.filledIn', { client })}</Quiet>;
}

type Focus = 'change' | 'choose' | 'list' | null;
type Person = Pick<EnquiryPerson, 'membershipId' | 'name'>;

/** Lead, after Hosted by: the proposed Member with Change and Remove, or No lead with Choose a lead; either opens the Members. */
export function LeadBlock({
  organisationId,
  proposed,
  off,
  onLead,
}: {
  organisationId: string;
  proposed: Person;
  off: boolean;
  onLead: (membershipId: string | null) => void;
}) {
  const { t } = useTranslation();
  const [person, setPerson] = useState<Person>(proposed);
  const [chosen, setChosen] = useState(true);
  const [picking, setPicking] = useState(false);
  const [focus, setFocus] = useState<Focus>(null);
  const [leads, setLeads] = useState<readonly Person[] | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const shown = chosen ? person.name : t('enquiryEvent.noLead');
  const choices = leads ?? [person];

  useEffect(() => {
    let current = true;
    api.enquiryLeads(organisationId).then(
      (found) => current && setLeads(found),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [organisationId]);

  useEffect(() => {
    if (focus === 'list') list.current?.querySelector('select')?.focus();
    if (focus === 'change') change.current?.focus();
    if (focus === 'choose') choose.current?.focus();
  }, [focus]);

  function open(): void {
    setPicking(true);
    setFocus('list');
  }

  return (
    <FormBlock title={t('enquiryEvent.lead')}>
      {picking ? (
        <div
          onBlur={(blur) => {
            if (blur.currentTarget.contains(blur.relatedTarget)) return;
            setPicking(false);
            setFocus(null);
          }}
        >
          <Select
            id="event-lead"
            refTo={list}
            label={t('enquiryEvent.members')}
            value={chosen ? person.membershipId : ''}
            placeholder={t('enquiryEvent.chooseLead')}
            choices={choices.map((one) => [one.membershipId, one.name] as const)}
            off={off}
            onChange={(picked) => {
              const found = choices.find((one) => one.membershipId === picked);
              if (found == null) return;
              setPerson(found);
              setChosen(true);
              setPicking(false);
              setFocus('change');
              onLead(found.membershipId);
            }}
          />
        </div>
      ) : (
        <div
          role="group"
          aria-label={t('enquiryEvent.leadNamed', { member: shown })}
          className="enq-lead"
        >
          <p className="enq-lead-name">{shown}</p>
          <p className="desk-help enq-lead-line">
            {chosen
              ? t('enquiryEvent.leadLine')
              : t('enquiryEvent.noRole', { member: person.name })}
          </p>
          <div className="enq-lead-actions">
            {chosen ? (
              <>
                <button
                  ref={change}
                  type="button"
                  className="desk-text"
                  disabled={off}
                  onClick={open}
                >
                  {t('enquiryEvent.change')}
                </button>
                <button
                  type="button"
                  className="desk-text"
                  disabled={off}
                  onClick={() => {
                    setChosen(false);
                    setFocus('choose');
                    onLead(null);
                  }}
                >
                  {t('enquiryEvent.remove')}
                </button>
              </>
            ) : (
              <button
                ref={choose}
                type="button"
                className="desk-text"
                disabled={off}
                onClick={open}
              >
                {t('enquiryEvent.chooseLead')}
              </button>
            )}
          </div>
        </div>
      )}
    </FormBlock>
  );
}

/** The last of the Overview's Details on an event made from an enquiry, to whoever the API names it to. */
export function FromEnquiryRow({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const [found, setFound] = useState<{ eventId: string; enquiry: EventEnquiry | null } | null>(
    null,
  );
  const enquiry = found?.eventId === eventId ? found.enquiry : null;

  useEffect(() => {
    let current = true;
    api.eventEnquiry(eventId).then(
      (from) => current && setFound({ eventId, enquiry: from }),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId]);

  if (enquiry == null) return null;

  return (
    <li className="ev-part">
      <Link className="desk-row ev-detail" to={enquiryPath(enquiry.id)}>
        <Lead name="message" />
        <RowWords
          title={t('enquiryEvent.fromEnquiry', {
            client: enquiry.clientName ?? t('enquiries.erase.erasedEnquiry'),
          })}
        />
        <Chevron />
      </Link>
    </li>
  );
}
