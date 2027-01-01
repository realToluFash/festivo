import type { AssistantDrafting } from '@soirely/api-client';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { AskOwner } from './MessagesWaysPast.tsx';
import { backOnWords } from './assistantParts.ts';

/** An area's chips over the input while the conversation is empty, then the cost line; `described` names each chip by that line. */
export function AssistChips({
  chips,
  cost,
  described = false,
  onAsk,
}: {
  chips: readonly string[];
  cost: string | null;
  described?: boolean;
  onAsk: (words: string) => void;
}) {
  const costId = useId();

  return (
    <div className="ap-draft-chips">
      <div className="ap-chip-row">
        {chips.map((words) => (
          <button
            key={words}
            type="button"
            className="ap-chip"
            aria-describedby={described && cost != null ? costId : undefined}
            onClick={() => onAsk(words)}
          >
            <AssistantMark size={14} />
            {words}
          </button>
        ))}
      </div>
      {cost != null && (
        <p id={costId} className="ap-cost">
          {cost}
        </p>
      )}
    </div>
  );
}

/** sc-3982's Questions only: drafting is off until the next period or credits, with Add credits to whoever can buy them. */
export function QuestionsOnly({
  drafting,
  event,
  canBuy,
  way = true,
}: {
  drafting: AssistantDrafting;
  event: { id: string; organisationId: string };
  canBuy: boolean;
  /** False where the floor plan's card already offers the way to more credits (sc-3996). */
  way?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="ap-credits">
      {drafting.backOn != null && (
        <p>{t('assistant.draftingOff', { date: backOnWords(drafting.backOn, dateLocale()) })}</p>
      )}
      {way &&
        (canBuy ? (
          <Link className="ap-pill is-secondary" to="/app/settings/plan-and-billing">
            {t('assistant.addCredits')}
          </Link>
        ) : (
          <AskOwner event={event} assistant />
        ))}
    </div>
  );
}
