import { messageSegments } from '@soirely/domain';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import type { CardAt, DraftChip, MessageCard } from '@soirely/api-client';
import { chipWords, draftToWords } from './draftWords.ts';
import { tokenName, tokenWord } from './messageWords.ts';
import './draftAssist.css';
import './messagesPreview.css';

export interface DraftCardActs {
  onUse: () => void;
  onDiscard: () => void;
  onUseThis: () => void;
  onKeep: () => void;
  onUndo: () => void;
}

/** A token as Insert makes it in the composer: its chip, read out as what fills it. */
function DraftText({ wire }: { wire: string }) {
  const { t } = useTranslation();

  return (
    <p className="dm-text">
      {messageSegments(wire).map((segment, at) =>
        segment.kind === 'text' ? (
          segment.text
        ) : (
          <span
            key={at}
            className="mg-token dm-token"
            role="img"
            aria-label={tokenName(t, segment.token)}
          >
            {tokenWord(t, segment.token)}
          </span>
        ),
      )}
    </p>
  );
}

/** sc-3994's card: the draft read-only until used, its audience as the composer's To names it with the server's count. */
export function DraftCardView({
  card,
  at,
  typed,
  acts,
}: {
  card: MessageCard;
  at: CardAt;
  typed: boolean;
  acts: DraftCardActs;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const { proposal } = card;

  if (at === 'discarded' || at === 'kept')
    return (
      <p className="dm-gone" data-said="card" tabIndex={-1}>
        <Glyph name="tick" size={18} weight={2.4} />
        <span>{t(at === 'discarded' ? 'draftAssist.discarded' : 'draftAssist.kept')}</span>
      </p>
    );

  if (proposal.kind === 'leftOut')
    return (
      <section className="dm-card is-left" aria-labelledby={titleId}>
        <h3 id={titleId} className="dm-left">
          <Glyph name="alert" size={18} weight={2.2} />
          <span>
            <span className="dm-left-label">{t('draftAssist.leftOut')}</span>{' '}
            {proposal.reason === '' ? t('draftAssist.incomplete') : proposal.reason}
          </span>
        </h3>
        <div className="dm-actions">
          <button type="button" className="ap-pill is-secondary" onClick={acts.onDiscard}>
            {t('draftAssist.discard')}
          </button>
        </div>
      </section>
    );

  const { draft } = proposal;
  const to = draftToWords(t, draft);

  return (
    <section className="dm-card" aria-labelledby={titleId}>
      <h3 id={titleId} className="visually-hidden">
        {t('draftAssist.draftFor')} {to}
      </h3>
      <dl className="dm-fields">
        <div className="dm-field is-to">
          <dt>{t('draftAssist.draftFor')}</dt>
          <dd>
            <span className="dm-to">{to}</span>
          </dd>
        </div>
        {draft.subject !== '' && (
          <div className="dm-field">
            <dt>{t('eventMessages.subject')}</dt>
            <dd className="dm-subject">{draft.subject}</dd>
          </div>
        )}
        <div className="dm-field">
          <dt>{t('eventMessages.message')}</dt>
          <dd>
            <DraftText wire={draft.message} />
          </dd>
        </div>
      </dl>
      {at === 'card' && typed && <p className="dm-note">{t('draftAssist.beside')}</p>}
      {at === 'card' && (
        <div className="dm-actions">
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={typed ? acts.onKeep : acts.onDiscard}
          >
            {t(typed ? 'draftAssist.keepMine' : 'draftAssist.discard')}
          </button>
          <button
            type="button"
            className="ap-pill is-primary"
            onClick={typed ? acts.onUseThis : acts.onUse}
          >
            {t(typed ? 'draftAssist.useThis' : 'draftAssist.useIt')}
          </button>
        </div>
      )}
      {at === 'opened' && (
        <p className="dm-note" data-said="card" tabIndex={-1}>
          {t('draftAssist.opened')}
        </p>
      )}
      {at === 'replaced' && (
        <div className="dm-undo">
          <p data-said="card" tabIndex={-1}>
            {t('draftAssist.replaced')}
          </p>
          <button type="button" className="ap-text" onClick={acts.onUndo}>
            {t('draftAssist.undo')}
          </button>
        </div>
      )}
    </section>
  );
}

/** The drafting chips in the empty conversation, with the cost line under them. */
export function DraftChips({
  chips,
  cost,
  onAsk,
  lead = null,
}: {
  chips: readonly DraftChip[];
  cost: string | null;
  onAsk: (words: string) => void;
  lead?: ReactNode;
}) {
  const { t } = useTranslation();
  const costId = useId();

  return (
    <div className="dm-chips">
      <div className="dm-chip-row">
        {lead}
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            className="dm-chip"
            aria-describedby={cost != null ? costId : undefined}
            onClick={() => onAsk(chipWords(t, chip))}
          >
            <AssistantMark size={14} />
            {chipWords(t, chip)}
          </button>
        ))}
      </div>
      {cost != null && (
        <p id={costId} className="dm-cost">
          {cost}
        </p>
      )}
    </div>
  );
}
