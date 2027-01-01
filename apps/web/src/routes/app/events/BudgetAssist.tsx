import {
  type BudgetLine,
  type CostCard,
  askedAsWords,
  costRefusalWords,
  headlineWords,
  movedWords,
  rateFigure,
  stillWords,
  unitOf,
} from '@soirely/api-client';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { RowWords } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import {
  type BudgetCard,
  type DraftLine,
  type DraftOffer,
  everyDiscarded,
  pendingOf,
  sourceWords,
  staleWords,
} from './budgetAssist.ts';
import './budgetAssist.css';

export interface BudgetCardActs {
  onAccept: (keys: readonly string[]) => void;
  onDiscard: (keys: readonly string[]) => void;
  onUndo: () => void;
  onAgain: (() => void) | null;
  undoable: readonly string[];
  againLine: string | null;
}

function SourceMark({
  line,
  eventType,
  currency,
}: {
  line: DraftLine;
  eventType: string;
  currency: string;
}) {
  const { t } = useTranslation();
  const words = sourceWords(t, line, eventType, currency, dateLocale());
  const guess = line.source === 'guess';

  return (
    <div className="bx-source">
      <span className={guess ? 'bx-ring is-guess' : 'bx-ring'} aria-hidden="true" />
      <div>
        <p className={guess ? 'bx-source-words is-guess' : 'bx-source-words'}>{words.source}</p>
        {words.detail != null && <p className="bx-detail">{words.detail}</p>}
      </div>
    </div>
  );
}

function Rate({ line, currency }: { line: DraftLine; currency: string }) {
  const { t } = useTranslation();
  const unit = unitOf(t, line.basis);

  return (
    <p className="bx-rate">
      <span className="bx-rate-figure">{rateFigure(line.rate, currency, dateLocale())}</span>
      {unit !== '' && <span className="bx-rate-unit">{unit}</span>}
    </p>
  );
}

/** A draft of lines with bases (sc-108): each line's rate and where it came from, Accept and Discard equal in weight, and no total. */
export function BudgetCardView({
  card,
  eventType,
  zone,
  acts,
}: {
  card: BudgetCard;
  eventType: string;
  zone: string;
  acts: BudgetCardActs;
}) {
  const { t } = useTranslation();
  const pending = pendingOf(card);
  const locale = dateLocale();

  if (everyDiscarded(card))
    return (
      <p className="bx-collapsed" data-said="card" tabIndex={-1}>
        {t('budgetAssist.allDiscarded')}
      </p>
    );

  return (
    <div className="bx-card">
      {card.lines.length > 0 && (
        <>
          <p>{t('budgetAssist.intro', { count: card.lines.length })}</p>
          <p className="bx-no-total">{t('budgetAssist.noTotal')}</p>
        </>
      )}
      {card.stale != null && (
        <div className="bx-stale" role="status">
          <Glyph name="alert" size={18} weight={2.2} />
          <p>{staleWords(t, card.stale, zone, locale)}</p>
        </div>
      )}
      {card.lines.length > 0 && (
        <ul className="bx-lines">
          {card.lines.map((line) => (
            <li key={line.key} className={`bx-line is-${line.fate}`} data-row={line.key}>
              <div className="bx-line-top">
                <div className="bx-line-name">
                  <p className="bx-name">{line.name}</p>
                  <p className="bx-meta">
                    {t(`vendors.categories.${line.category}`)} ·{' '}
                    {t(`budgetAssist.basis.${line.basis}`)}
                  </p>
                </div>
                {line.fate !== 'discarded' && <Rate line={line} currency={card.currency} />}
              </div>
              {line.fate === 'pending' && (
                <>
                  <SourceMark line={line} eventType={eventType} currency={card.currency} />
                  <div className="bx-line-acts">
                    <button
                      type="button"
                      className="ap-pill is-secondary bx-small"
                      data-accept={line.key}
                      onClick={() => acts.onAccept([line.key])}
                    >
                      {t('budgetAssist.accept')}
                      <span className="visually-hidden"> {line.name}</span>
                    </button>
                    <button
                      type="button"
                      className="ap-text"
                      onClick={() => acts.onDiscard([line.key])}
                    >
                      {t('budgetAssist.discard')}
                      <span className="visually-hidden"> {line.name}</span>
                    </button>
                  </div>
                </>
              )}
              {line.fate === 'accepted' && (
                <div className="bx-done">
                  <Glyph name="tick" size={18} weight={2.4} />
                  <p>{t('budgetAssist.added')}</p>
                  {acts.undoable.includes(line.key) && (
                    <button type="button" className="ap-text" onClick={acts.onUndo}>
                      {t('budgetAssist.undo')}
                      <span className="visually-hidden"> {line.name}</span>
                    </button>
                  )}
                </div>
              )}
              {line.fate === 'discarded' && (
                <div className="bx-done is-quiet">
                  <p>{t('budgetAssist.discarded')}</p>
                  {acts.undoable.includes(line.key) && (
                    <button type="button" className="ap-text" onClick={acts.onUndo}>
                      {t('budgetAssist.undo')}
                      <span className="visually-hidden"> {line.name}</span>
                    </button>
                  )}
                </div>
              )}
              {line.fate === 'refused' && (
                <div className="bx-refused">
                  <span className="bx-ring is-guess" aria-hidden="true" />
                  <p>{t('budgetAssist.notAdded')}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {card.leftOut.length > 0 && (
        <ul className="bx-left-out">
          {card.leftOut.map((one, at) => (
            <li key={at}>{t('budgetAssist.leftOut', { name: one.name, reason: one.reason })}</li>
          ))}
        </ul>
      )}
      {pending.length > 0 && card.stale == null && (
        <div className="bx-card-acts">
          <button
            type="button"
            className="ap-pill is-primary bx-first"
            onClick={() => acts.onAccept(pending.map((one) => one.key))}
          >
            {t('budgetAssist.acceptAll', { count: pending.length })}
          </button>
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => acts.onDiscard(pending.map((one) => one.key))}
          >
            {t('budgetAssist.discard')}
          </button>
        </div>
      )}
      {card.stale != null && acts.onAgain != null && (
        <div className="bx-again">
          <button type="button" className="ap-pill is-secondary bx-first" onClick={acts.onAgain}>
            {t('budgetAssist.draftAgain')}
          </button>
          {acts.againLine != null && <p className="bx-detail">{acts.againLine}</p>}
        </div>
      )}
    </div>
  );
}

/** sc-86's answer as it came back (sc-108): the headline and the figure it lands on, Asked as, and each line that moved. No figure is the model's. */
export function CostCardView({
  card,
  lines,
}: {
  card: CostCard;
  lines: readonly BudgetLine[] | null;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const refused = costRefusalWords(t, card);

  if (refused != null || card.kind !== 'costed') return <p>{refused}</p>;
  const { whatIf } = card;
  const head = headlineWords(t, whatIf, locale);
  const still = head.up == null;

  return (
    <div className="bx-card">
      <p>{t('budgetAssist.figuresOurs')}</p>
      <div className="bx-headline">
        {head.up === true && (
          <span className="bx-up" aria-hidden="true">
            ▲
          </span>
        )}
        <p>
          <span className="bx-headline-figure">{head.figure}</span>
          {head.lands != null && <span className="bx-detail"> · {head.lands}</span>}
        </p>
      </div>
      <p className="bx-asked">
        <span className="bx-label">{t('budgetAssist.askedAs')}</span> {askedAsWords(t, card)}
      </p>
      {still && stillWords(t, card) != null && <p className="bx-detail">{stillWords(t, card)}</p>}
      {whatIf.lines.length > 0 && (
        <>
          <p className="bx-label">{t('budgetAssist.whatItUsed')}</p>
          <ul className="bx-used">
            {whatIf.lines.map((one) => {
              const words = movedWords(
                t,
                one,
                lines?.find((line) => line.id === one.id) ?? null,
                whatIf.currency,
                locale,
              );

              return (
                <li key={one.id}>
                  <div>
                    <p className="bx-name">{one.label}</p>
                    <p className="bx-meta">
                      {one.known ? words.counts : t('decisionAnswer.notPricedYet')}
                    </p>
                  </div>
                  {one.known && words.change != null ? (
                    <p className="bx-delta">{words.change}</p>
                  ) : (
                    <p className="bx-unknown">
                      <span className="bx-ring is-unknown" aria-hidden="true" />
                      {t('decisionAnswer.notKnown')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="bx-detail">{t('budgetAssist.unmovedAbsent')}</p>
        </>
      )}
    </div>
  );
}

/** The Budget area's chips over the input while nothing is asked: Draft a budget, which a pending draft takes away and no credits disable, and the two cost questions. */
export function BudgetChips({
  offer,
  price,
  busy,
  onAsk,
}: {
  offer: DraftOffer;
  price: string | null;
  busy: boolean;
  onAsk: (words: string, forDraft: boolean) => void;
}) {
  const { t } = useTranslation();
  const priceId = useId();
  const drafts = offer === 'chip' || offer === 'out' || offer === 'loading';

  return (
    <div className="ap-draft-chips">
      <div className="bx-chips">
        {drafts && (
          <button
            type="button"
            className="bx-chip"
            disabled={offer !== 'chip' || busy}
            aria-describedby={price == null ? undefined : priceId}
            onClick={() => onAsk(t('budgetAssist.draftAsked'), true)}
          >
            <AssistantMark size={14} />
            {t('budgetAssist.draftChip')}
          </button>
        )}
        {(['guests', 'day'] as const).map((chip) => (
          <button
            key={chip}
            type="button"
            className="bx-chip"
            disabled={busy}
            onClick={() => onAsk(t(`budgetAssist.costChip.${chip}`), false)}
          >
            {t(`budgetAssist.costChip.${chip}`)}
          </button>
        ))}
      </div>
      {price != null && (
        <p id={priceId} className="bx-price">
          {price}
        </p>
      )}
    </div>
  );
}

/** The banner at the top of the Budget while a draft has pending lines, repeating the card's Accept all and Discard. */
export function DraftBanner({
  count,
  onAccept,
  onDiscard,
}: {
  count: number;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="bx-banner">
      <AssistantMark size={18} />
      <p>{t('budgetAssist.banner', { count })}</p>
      <button type="button" className="ap-pill is-primary" onClick={onAccept}>
        {t('budgetAssist.acceptAll', { count })}
      </button>
      <button type="button" className="ap-pill is-secondary" onClick={onDiscard}>
        {t('budgetAssist.discard')}
      </button>
    </div>
  );
}

/** A proposed line in its category: dashed, tagged, and Not counted in place of an amount. */
export function PendingRow({ line, currency }: { line: DraftLine; currency: string }) {
  const { t } = useTranslation();
  const unit = unitOf(t, line.basis);
  const rate = rateFigure(line.rate, currency, dateLocale());

  return (
    <div className="desk-row bt-row bx-pending">
      <RowWords
        title={line.name}
        lines={[
          unit === '' ? rate : t('budgetAssist.withUnit', { figure: rate, unit }),
          <span key="tag" className="bx-tag is-pending">
            {t('budgetAssist.proposedTag')}
          </span>,
        ]}
      />
      <span className="bx-amount is-not">{t('budget.notCounted')}</span>
    </div>
  );
}

/** What an accepted line, or a cost added after the draft, says under its name in the asker's budget. */
export function DraftTag({ kind, time }: { kind: 'byAssistant' | 'addedAfter'; time?: string }) {
  const { t } = useTranslation();

  return kind === 'byAssistant' ? (
    <span className="bx-tag">
      <AssistantMark size={14} />
      {t('budgetAssist.byAssistant')}
    </span>
  ) : (
    <span className="bx-tag">{t('budgetAssist.addedAfter', { time: time ?? '' })}</span>
  );
}
