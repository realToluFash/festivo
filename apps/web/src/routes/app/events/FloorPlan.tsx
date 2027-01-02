import type { AssistantDrafting, MeasurementSystem, RoomCharge } from '@soirely/api-client';
import {
  type FloorCard,
  type FloorRow,
  isNothingSeen,
  isOpenFloorRow,
  openFloorRows,
} from '@soirely/domain';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { costWords } from './assistantParts.ts';
import { FLOOR_FILE_ACCEPT, type PickedFile } from './floorPlanFile.ts';
import {
  fileLine,
  floorChargedWords,
  floorCredits,
  floorSummary,
  leftOutWords,
  partLine,
  partName,
  planCallsWords,
  refusalWords,
} from './floorPlanWords.ts';
import { AskOwner } from './MessagesWaysPast.tsx';
import type { FloorCardActs, FloorPlanFlow } from './useFloorPlan.ts';
import { numberFormat } from '@soirely/domain';
import './seatAssist.css';
import './floorPlan.css';

/** Who can put the credits right: Add credits to whoever can buy them, Ask an owner to anyone else. */
interface Buyer {
  event: { id: string; organisationId: string };
  canBuy: boolean;
}

function FileRow({ picked, onRemove }: { picked: PickedFile; onRemove?: () => void }) {
  const { t } = useTranslation();
  const { name } = picked.file;

  return (
    <div className="fp-file">
      <span className="fp-file-mark" aria-hidden="true">
        <Glyph name="map" size={18} weight={2} />
      </span>
      <div className="fp-file-words">
        <p className="fp-file-name">{name}</p>
        <p className="fp-file-what">{fileLine(t, currentLocale(), picked)}</p>
      </div>
      {onRemove != null && (
        <button
          type="button"
          className="desk-text"
          aria-label={t('floorAssist.removeAt', { name })}
          onClick={onRemove}
        >
          {t('floorAssist.remove')}
        </button>
      )}
    </div>
  );
}

function Trouble({ title, line }: { title: string; line: string }) {
  return (
    <div className="fp-trouble" role="alert">
      <Glyph name="alert" size={18} weight={2.2} />
      <div>
        <p className="fp-trouble-title">{title}</p>
        <p>{line}</p>
      </div>
    </div>
  );
}

function CreditsWay({ event, canBuy }: Buyer) {
  const { t } = useTranslation();

  return (
    <div className="fp-acts">
      {canBuy ? (
        <Link className="ap-pill is-secondary" to="/app/settings/plan-and-billing">
          {t('assistant.addCredits')}
        </Link>
      ) : (
        <AskOwner event={event} assistant />
      )}
    </div>
  );
}

/** What a floor plan costs, as any draft (sc-3989); nothing on a plan with no cap. */
function Cost({ drafting }: { drafting: AssistantDrafting }) {
  const { t } = useTranslation();
  const words = costWords(t, drafting);

  return words == null ? null : <p className="fp-cost">{words}</p>;
}

function Short({ drafting, buyer }: { drafting: AssistantDrafting; buyer: Buyer }) {
  const { t } = useTranslation();

  return (
    <>
      <Cost drafting={drafting} />
      <Trouble
        title={t('floorAssist.short')}
        line={t('floorAssist.shortLine', {
          needed: floorCredits(t, drafting.creditsPerDraft),
          count: drafting.creditsLeft,
        })}
      />
      <CreditsWay {...buyer} />
    </>
  );
}

function FilePick({ words, onFile }: { words: string; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <button type="button" className="ap-pill is-secondary" onClick={() => input.current?.click()}>
        {words}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={FLOOR_FILE_ACCEPT}
        aria-label={words}
        onChange={(event) => {
          const file = event.target.files?.[0];

          event.target.value = '';
          if (file != null) onFile(file);
        }}
      />
    </>
  );
}

/** The action: what a floor plan costs, the file chosen or dropped, and its upload, each trouble said where it happened. */
export function FloorAskCard({
  flow,
  drafting,
  buyer,
  held,
}: {
  flow: FloorPlanFlow;
  drafting: AssistantDrafting;
  buyer: Buyer;
  /** Another question is being answered, or there is no connection: nothing can be sent. */
  held: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { step } = flow;
  const priced = costWords(t, drafting) != null;
  const cost = <Cost drafting={drafting} />;
  const remove = () => flow.press({ at: 'open' });
  const another = (
    <div className="fp-acts">
      <FilePick words={t('floorAssist.another')} onFile={flow.choose} />
    </div>
  );

  return (
    <section className="sa-card fp-card" aria-labelledby={id}>
      <h3 id={id} className="sa-first">
        {t('floorAssist.title')}
      </h3>
      {(step.at === 'idle' || step.at === 'open') && (
        <>
          <p className="fp-lead">{t('floorAssist.lead')}</p>
          {drafting.on ? (
            <>
              {priced && (
                <div>
                  {cost}
                  <p className="fp-small">{t('floorAssist.whenCharged')}</p>
                </div>
              )}
              <div
                className="fp-drop"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const file = event.dataTransfer.files[0];

                  if (file != null) flow.choose(file);
                }}
              >
                <div className="fp-pick">
                  <FilePick words={t('floorAssist.choose')} onFile={flow.choose} />
                  <span className="fp-small">{t('floorAssist.drop')}</span>
                </div>
                <p className="fp-small">{t('floorAssist.takes')}</p>
              </div>
            </>
          ) : (
            <Short drafting={drafting} buyer={buyer} />
          )}
        </>
      )}
      {step.at === 'chosen' && (
        <>
          <FileRow picked={step.picked} onRemove={remove} />
          <div>
            {cost}
            <p className="fp-small">
              {priced && `${t('floorAssist.whenCharged')} `}
              {t('floorAssist.kept')}
            </p>
          </div>
          <div className="fp-acts">
            <button
              type="button"
              className="ap-pill is-primary"
              disabled={held}
              onClick={() => flow.send(step.picked)}
            >
              {t('floorAssist.send')}
            </button>
          </div>
        </>
      )}
      {step.at === 'uploading' && (
        <>
          <FileRow picked={step.picked} />
          <div>
            <p className="fp-cost">
              {t('floorAssist.uploading', {
                percent: numberFormat(currentLocale(), {
                  style: 'percent',
                  maximumFractionDigits: 0,
                }).format(step.part),
              })}
            </p>
            <progress
              className="fp-bar"
              max={1}
              value={step.part}
              aria-label={step.picked.file.name}
            />
            {priced && <p className="fp-small">{t('floorAssist.notCharged')}</p>}
          </div>
          <div className="fp-acts">
            <button type="button" className="ap-pill is-secondary" onClick={flow.cancel}>
              {t('floorAssist.cancel')}
            </button>
          </div>
        </>
      )}
      {step.at === 'failed' && (
        <>
          <FileRow picked={step.picked} onRemove={remove} />
          <Trouble title={t('floorAssist.failed')} line={t('floorAssist.failedLine')} />
          {cost}
          <div className="fp-acts">
            <button
              type="button"
              className="ap-pill is-primary"
              disabled={held}
              onClick={() => flow.send(step.picked)}
            >
              {t('assistant.tryAgain')}
            </button>
          </div>
        </>
      )}
      {step.at === 'refused' && (
        <>
          <FileRow picked={step.picked} onRemove={remove} />
          <Trouble {...refusalWords(t, currentLocale(), step.picked, step.why)} />
          {cost}
          {another}
        </>
      )}
      {step.at === 'notRead' && (
        <>
          <FileRow picked={step.picked} onRemove={remove} />
          <Trouble
            title={t('floorAssist.notRead')}
            line={`${step.words} ${t('floorAssist.nothingCharged')}`}
          />
          {cost}
          {another}
        </>
      )}
      {step.at === 'outOfCredits' && (
        <>
          <FileRow picked={step.picked} onRemove={remove} />
          <Trouble
            title={t('floorAssist.short')}
            line={t('floorAssist.outLine', {
              needed: floorCredits(t, drafting.creditsPerDraft),
              count: drafting.creditsLeft,
            })}
          />
          {cost}
          <CreditsWay {...buyer} />
        </>
      )}
    </section>
  );
}

/** The action again over the input, once a conversation has begun: its chip and cost, or why there is none. */
export function FloorChip({
  drafting,
  buyer,
  held,
  onOpen,
}: {
  drafting: AssistantDrafting;
  buyer: Buyer;
  held: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const costId = useId();
  const cost = costWords(t, drafting);

  if (!drafting.on)
    return (
      <div className="fp-short">
        <Short drafting={drafting} buyer={buyer} />
      </div>
    );
  return (
    <div className="ap-draft-chips">
      <div className="ap-chip-row">
        <button
          type="button"
          className="ap-chip"
          disabled={held}
          aria-describedby={cost == null ? undefined : costId}
          onClick={onOpen}
        >
          <AssistantMark size={14} />
          {t('floorAssist.title')}
        </button>
      </div>
      {cost != null && (
        <p id={costId} className="ap-cost">
          {cost}
        </p>
      )}
    </div>
  );
}

/** A room with no size has nothing to place a plan within. */
export function FloorSizeFirst() {
  const { t } = useTranslation();

  return (
    <p className="sa-instead">
      <Glyph name="info" size={18} weight={2.2} />
      <span>{t('floorAssist.sizeFirst')}</span>
    </p>
  );
}

function RowMark({ at }: { at: FloorRow['at'] }) {
  const { t } = useTranslation();

  if (at === 'pending')
    return (
      <span className="sa-proposed">
        <span className="sa-dash" aria-hidden="true" />
        {t('seatAssist.proposed')}
      </span>
    );
  if (at === 'added')
    return (
      <span className="sa-seated">
        <Glyph name="tick" size={15} weight={2.6} />
        {t('floorAssist.added')}
      </span>
    );
  if (at === 'refused')
    return (
      <span className="fp-refused">
        <Glyph name="alert" size={16} weight={2.2} />
        {t('floorAssist.notAdded')}
      </span>
    );
  return (
    <span className="fp-gone">
      <Glyph name="minus" size={15} weight={2.6} />
      {t('floorAssist.discarded')}
    </span>
  );
}

const LOOKS = {
  pending: 'pending',
  added: 'accepted',
  refused: 'stale',
  discarded: 'discarded',
} as const;

function Row({
  row,
  system,
  acts,
}: {
  row: FloorRow;
  system: MeasurementSystem;
  acts: FloorCardActs;
}) {
  const { t } = useTranslation();
  const { part, at } = row;
  const { key } = part;
  const name = partName(t, part);
  const calls = planCallsWords(t, part);
  const { onBringBack } = acts;

  return (
    <li className={`sa-row fp-row is-${LOOKS[at]}`} data-row={key}>
      <div className="fp-row-top">
        <div className="fp-row-words">
          <h4 className="sa-table">{name}</h4>
          <p className="sa-count">{partLine(t, currentLocale(), system, part)}</p>
          <RowMark at={at} />
        </div>
        {isOpenFloorRow(row) && (
          <div className="sa-acts">
            <button
              type="button"
              className="desk-text"
              data-accept
              aria-label={t('seatAssist.acceptAt', { table: name })}
              onClick={() => acts.onAccept(key)}
            >
              {t('seatAssist.accept')}
            </button>
            <button
              type="button"
              className="desk-text"
              aria-label={t('seatAssist.discardAt', { table: name })}
              onClick={() => acts.onDiscard(key)}
            >
              {t('seatAssist.discard')}
            </button>
          </div>
        )}
        {at === 'discarded' && onBringBack != null && (
          <div className="sa-acts">
            <button
              type="button"
              className="desk-text"
              aria-label={t('floorAssist.bringBackAt', { name })}
              onClick={() => onBringBack(key)}
            >
              {t('floorAssist.bringBack')}
            </button>
          </div>
        )}
      </div>
      {calls != null && at !== 'discarded' && <p className="sa-why">{calls}</p>}
      {at === 'refused' && <p className="sa-why">{row.why}</p>}
    </li>
  );
}

function LeftOutList({
  leftOut,
  system,
}: {
  leftOut: FloorCard['leftOut'];
  system: MeasurementSystem;
}) {
  const { t } = useTranslation();

  if (leftOut.length === 0) return null;
  return (
    <section className="sa-out" data-row="end">
      <h4 className="sa-sub">{t('floorAssist.leftOut', { count: leftOut.length })}</h4>
      <ul>
        {leftOut.map((one, at) => {
          const { name, what } = leftOutWords(t, currentLocale(), system, one);

          return (
            <li key={at}>
              <span className="sa-who">{name}</span>
              {what != null && <span className="sa-count">{what}</span>}
              <span className="sa-reason">
                <Glyph name="alert" size={16} weight={2.2} />
                <span>
                  <span className="sa-label">{t('seatAssist.leftOutLine')}</span> {one.reason}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The room a floor plan proposes, in words: a row for each table and feature, then what was left out, so it is reviewed without seeing the picture (WCAG 1.1.1). */
export function FloorCardView({
  card,
  system,
  acts,
}: {
  card: FloorCard;
  system: MeasurementSystem;
  acts: FloorCardActs;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { rows, leftOut, charged } = card;
  const open = openFloorRows(card);

  if (isNothingSeen(card))
    return (
      <>
        <p>{t('floorAssist.nothingSeen', { file: card.file })}</p>
        <p className="fp-cost">{floorChargedWords(t, charged)}</p>
      </>
    );
  return (
    <section className="sa-card fp-card" aria-labelledby={id}>
      <div className="sa-top">
        <h3 id={id} className="sa-first">
          {rows.length === 0 ? t('floorAssist.nothingToAdd') : floorSummary(t, rows)}
        </h3>
        {(rows.length === 0 || leftOut.length > 0) && (
          <p className="fp-small">
            {rows.length === 0
              ? t('floorAssist.nothingToAddLine')
              : t('floorAssist.leftOutCount', { count: leftOut.length })}
          </p>
        )}
        <p className="fp-cost">{floorChargedWords(t, charged)}</p>
      </div>
      {open.length > 0 && (
        <div className="sa-card-acts">
          <button type="button" className="ap-pill is-primary" onClick={() => acts.onAccept(null)}>
            {t('floorAssist.acceptAll', { count: open.length })}
          </button>
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => acts.onDiscard(null)}
          >
            {t('seatAssist.discard')}
          </button>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="sa-rows">
          {rows.map((row) => (
            <Row key={row.part.key} row={row} system={system} acts={acts} />
          ))}
        </ul>
      )}
      <LeftOutList leftOut={leftOut} system={system} />
    </section>
  );
}

/** Start again's question while an item is undecided: what the proposal used is its own charge, not today's price. */
export function ClearFloorAsk({
  charged,
  onKeep,
  onGo,
}: {
  charged: RoomCharge;
  onKeep: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation();
  const { layers, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div ref={setHost} className="desk desk-layers" />
      <Ask
        title={t('floorAssist.clearAsk')}
        line={
          charged.includedDraft
            ? t('floorAssist.clearLineDraft')
            : t('floorAssist.clearLine', { count: charged.credits })
        }
        keep={t('floorAssist.keepIt')}
        go={t('seatAssist.discard')}
        onKeep={onKeep}
        onGo={onGo}
      />
    </LayersContext>
  );
}
