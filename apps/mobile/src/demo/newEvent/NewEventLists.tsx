import type { EventType } from '@soirely/domain';

import { ListSheet } from '../editPart/ListSheet.tsx';
import { currenciesFound, typeWords, typesFound } from '../editPart/partLines.ts';
import { type Draft, wallAt } from '../editPart/partRules.ts';
import { ZoneSheet } from '../editPart/ZoneSheet.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { ENQUIRY, ORG } from './newEventSample.ts';

export interface Listed {
  which: 'type' | 'timeZone' | 'currency' | 'lead';
  /** Searched for already. */
  typed?: string | undefined;
}

/** The lists a new event is chosen from, each over the page. A choice closes it. */
export function NewEventLists({
  list: { which, typed },
  draft,
  lead,
  speech,
  onDraft,
  onLead,
  onClose,
  testID,
}: {
  list: Listed;
  draft: Draft;
  lead: string | null;
  speech: Speech;
  onDraft: (change: Partial<Draft>) => void;
  onLead: (name: string) => void;
  onClose: () => void;
  testID: string;
}) {
  const { t } = speech;
  const shared = { typed, speech, onClose };
  const takes = (change: Partial<Draft>) => {
    onDraft(change);
    onClose();
  };

  switch (which) {
    case 'type':
      return (
        <ListSheet
          {...shared}
          title={t('eventForm.type')}
          search={t('eventForm.searchType')}
          found={(sought) => {
            const types = typesFound(speech, sought);

            return {
              rows: types.map((type) => ({ key: type, title: typeWords(speech, type) })),
              none: types.length > 0 ? null : t('search.nothing', { term: sought.trim() }),
            };
          }}
          value={draft.type}
          least={48}
          onPick={(type) => takes({ type: type as EventType })}
          testID={`${testID}.types`}
        />
      );
    case 'currency':
      return (
        <ListSheet
          {...shared}
          title={t('eventForm.currency')}
          search={t('orgGeneral.searchCurrency')}
          found={(sought) => {
            const { shown, unmatched } = currenciesFound(speech, ORG.currency, sought);

            return {
              rows: shown.map(({ code, name }) => ({ key: code, title: name })),
              none: unmatched == null ? null : t('eventEdit.noCurrency', { typed: unmatched }),
            };
          }}
          value={draft.currency}
          least={48}
          onPick={(currency) => takes({ currency })}
          testID={`${testID}.currencies`}
        />
      );
    case 'timeZone':
      return (
        <ZoneSheet
          speech={speech}
          onClose={onClose}
          value={draft.zone}
          start={wallAt(draft, 'starts')}
          onPick={(zone) => takes({ zone })}
        />
      );
    case 'lead':
      return (
        <ListSheet
          {...shared}
          title={t('enquiries.event.chooseLead')}
          found={() => ({
            rows: ENQUIRY.leads.map((name) => ({ key: name, title: name })),
            none: null,
          })}
          value={lead ?? ''}
          least={48}
          onPick={(name) => {
            onLead(name);
            onClose();
          }}
          testID={`${testID}.leads`}
        />
      );
  }
}
