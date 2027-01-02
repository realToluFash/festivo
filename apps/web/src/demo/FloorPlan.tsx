import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { Glyph } from '../components/Glyph.tsx';
import { Ask, type Tell } from '../components/SettingsParts.tsx';
import { focusWhenFree, useHandOver } from '../layers.ts';
import { Sparkle, useAssistantShared } from './AssistantPanel.tsx';
import { spent } from './assistantDraft.ts';
import { AW } from './assistantPanel.ts';
import {
  type Floor,
  type FloorRow,
  type FloorStep,
  type LeftOut,
  type PlanFile,
  FP,
  GOOD,
  LEFT_OUT_FR,
  REFUSED,
  UNDO_MS,
  acceptThings,
  arrived,
  broughtBack,
  canPropose,
  chargedWords,
  clearWords,
  costWords,
  creditsCharged,
  discardThings,
  isOpen,
  outWords,
  proposalCleared,
  psay,
  shortWords,
  startedAgain,
  summary,
  thingLine,
  thingName,
  undoGone,
  undoOffered,
} from './floorPlan.ts';
import { nameOf } from './roomFeatures.ts';
import { ChairMark } from './SeatingRoom.tsx';
import { CHAIR_R, chairsOf, isRound, turn } from './seating.ts';
import { useSeating } from './seatingContext.ts';
import { textWidth } from './seatingText.ts';
import { Icon } from './SeatingGlyph.tsx';
import './assistantPanel.css';
import '../routes/app/events/seatAssist.css';
import './seatAssist.css';
import '../routes/app/events/floorPlan.css';

const percent = new Intl.NumberFormat('en-GB', { style: 'percent' });
const f = (value: number) => Math.round(value * 10) / 10;

function Tag({ x, y, words }: { x: number; y: number; words: string }) {
  const w = textWidth(words, '600 12px "Instrument Sans", sans-serif', 6.2) + 14;

  return (
    <g>
      <rect className="fp-tag" x={f(x - w / 2)} y={f(y - 10)} width={f(w)} height="20" rx="6" />
      <text
        className="st-name is-proposed"
        x={f(x)}
        y={f(y)}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {words}
      </text>
    </g>
  );
}

/** Every item neither added nor discarded, dashed beside what the room holds; the panel's list says the same in words. */
export function ProposedLayer({ s, ox, oy }: { s: number; ox: number; oy: number }) {
  const { ui } = useSeating();
  const open = (ui.floor?.proposal?.rows ?? []).filter(isOpen);

  if (open.length === 0) return null;
  const end = ox + (ui.plan.room?.w ?? 0) * s - 24;

  return (
    <g className="fp-layer" aria-hidden="true">
      <g data-proposed="legend">
        <circle className="fp-shape" cx={f(end - 68)} cy={f(oy - 14)} r="6" />
        <text
          className="fp-legend"
          x={f(end)}
          y={f(oy - 14)}
          textAnchor="end"
          dominantBaseline="central"
        >
          {FP.proposed}
        </text>
      </g>
      {open.map(({ id, thing }) => {
        if (thing.what === 'feature') {
          const one = thing.feature;
          const x = ox + one.x * s;
          const y = oy + one.y * s;
          const w = one.w * s;
          const l = one.l * s;
          const small = one.kind === 'exit' || one.kind === 'pillar';
          const wide = textWidth(nameOf(one), '600 12px "Instrument Sans", sans-serif', 6.2) / 2;
          const right = ox + (ui.plan.room?.w ?? 0) * s - 24;

          return (
            <g key={id} data-proposed={id}>
              <g transform={`rotate(${one.rot} ${f(x)} ${f(y)})`}>
                {one.shape === 'oval' ? (
                  <ellipse className="fp-shape" cx={f(x)} cy={f(y)} rx={f(w / 2)} ry={f(l / 2)} />
                ) : (
                  <rect
                    className="fp-shape"
                    x={f(x - w / 2)}
                    y={f(y - l / 2)}
                    width={f(w)}
                    height={f(l)}
                    rx="2"
                  />
                )}
              </g>
              <Tag
                x={Math.min(x, right - wide)}
                y={small ? y + (one.kind === 'exit' ? w / 2 + 14 : l / 2 + 14) : y}
                words={nameOf(one)}
              />
            </g>
          );
        }
        const { item } = thing;
        const x = ox + item.x * s;
        const y = oy + item.y * s;
        const w = (item.w ?? 0) * s;
        const l = (item.l ?? 0) * s;
        const wide = textWidth(item.name, '600 12px "Instrument Sans", sans-serif', 6.2) + 14;
        const inside = wide <= (isRound(item) ? (item.d ?? 0) * s : w);

        return (
          <g key={id} data-proposed={id}>
            {isRound(item) ? (
              <circle className="fp-shape" cx={f(x)} cy={f(y)} r={f(((item.d ?? 0) / 2) * s)} />
            ) : (
              <rect
                className="fp-shape"
                x={f(x - w / 2)}
                y={f(y - l / 2)}
                width={f(w)}
                height={f(l)}
                rx="3"
              />
            )}
            {chairsOf(item).map((point, index) => {
              const [px, py] = turn(point, item.rot);

              return (
                <ChairMark
                  key={index}
                  x={x + px * s}
                  y={y + py * s}
                  r={CHAIR_R * s}
                  chair={{ state: 'proposed' }}
                />
              );
            })}
            <Tag
              x={x}
              y={
                inside ? y : y + ((isRound(item) ? (item.d ?? 0) : (item.l ?? 0)) / 2 + 60) * s + 6
              }
              words={item.name}
            />
          </g>
        );
      })}
    </g>
  );
}

function FileRow({ file, onRemove }: { file: PlanFile; onRemove?: (() => void) | undefined }) {
  return (
    <div className="fp-file">
      <span className="fp-file-mark" aria-hidden="true">
        <Icon name="map" size={18} weight={2} />
      </span>
      <div className="fp-file-words">
        <p className="fp-file-name">{file.name}</p>
        <p className="fp-file-what">{file.what}</p>
      </div>
      {onRemove != null && (
        <button
          type="button"
          className="desk-text"
          aria-label={psay(FP.removeAt, { name: file.name })}
          onClick={onRemove}
        >
          {FP.remove}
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

const inPanel = (selector: string) => document.querySelector<HTMLElement>(`.ap ${selector}`);
const input = () => inPanel('.ap-input');
const cardStart = () => inPanel('.fp-card .ap-pill') ?? input();

/** The first open item's Accept from this one on, itself included as a refused item stays open, round to the first, or the question field once none is left. */
function openAccept(id?: string): HTMLElement | null {
  const rows = [...document.querySelectorAll<HTMLElement>('.ap .fp-row')];
  const from = Math.max(
    0,
    rows.findIndex((row) => row.dataset.row === id),
  );

  return (
    [...rows.slice(from), ...rows.slice(0, from)]
      .map((row) => row.querySelector<HTMLElement>('[data-accept]'))
      .find((accept) => accept != null) ?? input()
  );
}

function CreditsWay({ floor, tell }: { floor: Floor; tell: Tell }) {
  const { set } = useSeating();
  const handOver = useHandOver();

  if (floor.canBuy)
    return (
      <div className="fp-acts">
        <button
          type="button"
          className="ap-pill is-secondary"
          onClick={() => tell('Plan and billing has its own design.')}
        >
          {AW.addCredits}
        </button>
      </div>
    );
  if (floor.asked)
    return (
      <p className="ap-sent" role="status">
        <Glyph name="tick" size={18} weight={2.4} />
        <span>{AW.ownerSent(1)}</span>
      </p>
    );
  return (
    <div className="fp-acts">
      <button
        type="button"
        className="ap-pill is-secondary"
        onClick={() => {
          set((now) =>
            now.floor == null ? now : { ...now, floor: { ...now.floor, asked: true } },
          );
          handOver(input);
        }}
      >
        {AW.askOwner}
      </button>
    </div>
  );
}

function Cost({ floor, className = 'fp-cost' }: { floor: Floor; className?: string }) {
  const words = costWords(floor.allowance);

  return words == null ? null : <p className={className}>{words}</p>;
}

function Short({ floor, tell }: { floor: Floor; tell: Tell }) {
  return (
    <>
      <Cost floor={floor} />
      <Trouble title={FP.short} line={shortWords(floor.allowance.credits)} />
      <CreditsWay floor={floor} tell={tell} />
    </>
  );
}

function AskCard({ floor, go, tell }: { floor: Floor; go: (step: FloorStep) => void; tell: Tell }) {
  const id = useId();
  const { step, allowance } = floor;
  const handOver = useHandOver();
  const priced = costWords(allowance) != null;
  const cost = <Cost floor={floor} />;
  const press = (next: FloorStep) => {
    go(next);
    handOver(cardStart);
  };
  const reset = () => press({ at: 'idle' });
  const send = (file: PlanFile) => press({ at: 'uploading', file, percent: 0 });

  return (
    <section className="sa-card fp-card" aria-labelledby={id}>
      <h3 id={id} className="sa-first">
        {FP.title}
      </h3>
      {step.at === 'idle' && (
        <>
          <p className="fp-lead">{FP.lead}</p>
          {!spent(allowance) ? (
            <>
              {priced && (
                <div>
                  {cost}
                  <p className="fp-small">{FP.whenCharged}</p>
                </div>
              )}
              <div
                className="fp-drop"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  go({ at: 'chosen', file: GOOD });
                }}
              >
                <div className="fp-pick">
                  <button
                    type="button"
                    className="ap-pill is-secondary"
                    onClick={() => press({ at: 'chosen', file: GOOD })}
                  >
                    {FP.choose}
                  </button>
                  <span className="fp-small">{FP.drop}</span>
                </div>
                <p className="fp-small">{FP.takes}</p>
              </div>
            </>
          ) : (
            <Short floor={floor} tell={tell} />
          )}
        </>
      )}
      {step.at === 'chosen' && (
        <>
          <FileRow file={step.file} onRemove={reset} />
          <div>
            {cost}
            <p className="fp-small">
              {priced && `${FP.whenCharged} `}
              {FP.kept}
            </p>
          </div>
          <div className="fp-acts">
            <button type="button" className="ap-pill is-primary" onClick={() => send(step.file)}>
              {FP.send}
            </button>
          </div>
        </>
      )}
      {step.at === 'uploading' && (
        <>
          <FileRow file={step.file} />
          <div>
            <p className="fp-cost">
              {psay(FP.uploading, { percent: percent.format(step.percent) })}
            </p>
            <progress className="fp-bar" max={1} value={step.percent} aria-label={step.file.name} />
            {priced && <p className="fp-small">{FP.notCharged}</p>}
          </div>
          <div className="fp-acts">
            <button
              type="button"
              className="ap-pill is-secondary"
              onClick={() => press({ at: 'chosen', file: step.file })}
            >
              {FP.cancel}
            </button>
          </div>
        </>
      )}
      {step.at === 'failed' && (
        <>
          <FileRow file={step.file} onRemove={reset} />
          <Trouble title={FP.failed} line={FP.failedLine} />
          {cost}
          <div className="fp-acts">
            <button type="button" className="ap-pill is-primary" onClick={() => send(step.file)}>
              {FP.tryAgain}
            </button>
          </div>
        </>
      )}
      {step.at === 'refused' && (
        <>
          <FileRow file={REFUSED[step.why].file} onRemove={reset} />
          <Trouble
            title={REFUSED[step.why].title}
            line={`${REFUSED[step.why].line} ${FP.nothingSent}`}
          />
          {cost}
          <div className="fp-acts">
            <button
              type="button"
              className="ap-pill is-secondary"
              onClick={() => press({ at: 'chosen', file: GOOD })}
            >
              {FP.another}
            </button>
          </div>
        </>
      )}
      {step.at === 'outOfCredits' && (
        <>
          <FileRow file={step.file} onRemove={reset} />
          <Trouble title={FP.short} line={outWords(allowance.credits)} />
          {cost}
          <CreditsWay floor={floor} tell={tell} />
        </>
      )}
    </section>
  );
}

function Row({
  row,
  onAccept,
  onDiscard,
  onBack,
}: {
  row: FloorRow;
  onAccept: () => void;
  onDiscard: () => void;
  onBack: () => void;
}) {
  const name = thingName(row.thing);
  const look = row.at === 'added' ? 'accepted' : row.at === 'refused' ? 'stale' : row.at;

  return (
    <li className={`sa-row fp-row is-${look}`} data-row={row.id}>
      <div className="fp-row-top">
        <div className="fp-row-words">
          <h4 className="sa-table">{name}</h4>
          <p className="sa-count">{thingLine(row.thing)}</p>
          {row.at === 'pending' && (
            <span className="sa-proposed">
              <span className="sa-dash" aria-hidden="true" />
              {FP.proposed}
            </span>
          )}
          {row.at === 'added' && (
            <span className="sa-seated">
              <Glyph name="tick" size={15} weight={2.6} />
              {FP.added}
            </span>
          )}
          {row.at === 'refused' && (
            <span className="fp-refused">
              <Glyph name="alert" size={16} weight={2.2} />
              {FP.notAdded}
            </span>
          )}
          {row.at === 'discarded' && (
            <span className="fp-gone">
              <Glyph name="minus" size={15} weight={2.6} />
              {FP.discarded}
            </span>
          )}
        </div>
        {row.at !== 'added' && (
          <div className="sa-acts">
            {isOpen(row) ? (
              <>
                <button
                  type="button"
                  className="desk-text"
                  data-accept
                  aria-label={psay(FP.acceptAt, { name })}
                  onClick={onAccept}
                >
                  {FP.accept}
                </button>
                <button
                  type="button"
                  className="desk-text"
                  aria-label={psay(FP.discardAt, { name })}
                  onClick={onDiscard}
                >
                  {FP.discard}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="desk-text"
                aria-label={psay(FP.bringBackAt, { name })}
                onClick={onBack}
              >
                {FP.bringBack}
              </button>
            )}
          </div>
        )}
      </div>
      {row.thing.what === 'table' && row.thing.calls != null && row.at !== 'discarded' && (
        <p className="sa-why">{psay(FP.planCalls, { label: row.thing.calls })}</p>
      )}
      {row.at === 'refused' && <p className="sa-why">{row.why}</p>}
    </li>
  );
}

function LeftOutList({ leftOut, fr }: { leftOut: readonly LeftOut[]; fr: boolean }) {
  return (
    <section className="sa-out" lang={fr ? 'fr' : undefined} data-row="end">
      <h4 className="sa-sub">
        {psay(fr ? LEFT_OUT_FR.heading : FP.leftOut, { n: leftOut.length })}
      </h4>
      <ul>
        {leftOut.map((one) => (
          <li key={`${one.name} ${one.reason}`}>
            <span className="sa-who">{one.name}</span>
            {!fr && <span className="sa-count">{one.what}</span>}
            <span className="sa-reason">
              <Glyph name="alert" size={16} weight={2.2} />
              <span>
                <span className="sa-label">{fr ? LEFT_OUT_FR.label : FP.leftOutLabel}</span>{' '}
                {fr ? LEFT_OUT_FR.outOfReach : one.reason}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProposalCard({ floor }: { floor: Floor }) {
  const { set } = useSeating();
  const handOver = useHandOver();
  const id = useId();
  const { proposal } = floor;

  if (proposal == null) return null;
  const { rows, leftOut } = proposal;
  const open = rows.filter(isOpen);

  return (
    <section className="sa-card fp-card" aria-labelledby={id}>
      <div className="sa-top">
        <h3 id={id} className="sa-first">
          {rows.length === 0 ? FP.nothingToAdd : summary(rows)}
        </h3>
        <p className="fp-small">
          {rows.length === 0 ? FP.nothingToAddLine : psay(FP.leftOutCount, { n: leftOut.length })}
        </p>
        <p className="fp-cost">{chargedWords(proposal.charge)}</p>
      </div>
      {open.length > 0 && (
        <div className="sa-card-acts">
          <button
            type="button"
            className="ap-pill is-primary"
            onClick={() => {
              set((now) => acceptThings(now, null));
              handOver(() => openAccept());
            }}
          >
            {psay(FP.acceptAll, { n: open.length })}
          </button>
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => {
              set((now) => discardThings(now, null));
              handOver(input);
            }}
          >
            {FP.discard}
          </button>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="sa-rows">
          {rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              onAccept={() => {
                set((now) => acceptThings(now, [row.id]));
                handOver(() => openAccept(row.id));
              }}
              onDiscard={() => {
                set((now) => discardThings(now, row.id));
                handOver(() => openAccept(row.id));
              }}
              onBack={() => set((now) => broughtBack(now, row.id))}
            />
          ))}
        </ul>
      )}
      <LeftOutList leftOut={leftOut} fr={floor.fr === true} />
    </section>
  );
}

function focusInput(): void {
  focusWhenFree(input);
}

/** Start again's question while an item is undecided (Decided, 29 Dec): what the proposal used is its own charge, not today's price. */
export function ClearProposalAsk() {
  const { ui, set } = useSeating();
  const charge = ui.floor?.proposal?.charge;

  if (charge == null) return null;
  return (
    <Ask
      title={FP.clearAsk}
      line={clearWords(charge)}
      keep={FP.keepIt}
      go={FP.discard}
      onKeep={() => set((now) => ({ ...now, asking: null }))}
      onGo={() => {
        set(proposalCleared);
        focusInput();
      }}
    />
  );
}

/** sc-3996: sc-3982's panel beside Seating with the floor-plan action, its upload and the room it proposes. */
export function FloorAside({
  eventName,
  tell,
  inert = false,
}: {
  eventName: string;
  tell: Tell;
  inert?: boolean;
}) {
  const shared = useAssistantShared();
  const { ui, set } = useSeating();
  const titleId = useId();
  const [typed, setTyped] = useState(ui.floor?.question ?? '');
  const body = useRef<HTMLDivElement>(null);
  const [seededUndo] = useState(ui.undo);
  const handOver = useHandOver();
  const floor = ui.floor;
  const open = shared?.open ?? false;
  const step = floor?.step;
  const scrollTo = floor?.scrollTo;

  useLayoutEffect(() => {
    const row = body.current?.querySelector<HTMLElement>(`[data-row="${scrollTo ?? ''}"]`);

    if (body.current != null && row != null)
      body.current.scrollTop = row.offsetTop - body.current.offsetTop - 12;
  }, [scrollTo, open]);

  const go = (next: FloorStep) =>
    set((now) => (now.floor == null ? now : { ...now, floor: { ...now.floor, step: next } }));

  useEffect(() => {
    if (step?.at !== 'uploading' || step.still === true) return;
    const next = setTimeout(() => {
      const held = body.current?.contains(document.activeElement) === true;

      set((now) =>
        now.floor == null
          ? now
          : step.percent >= 1
            ? arrived(now, step.file)
            : {
                ...now,
                floor: {
                  ...now.floor,
                  step: { ...step, percent: Math.min(1, step.percent + 0.25) },
                },
              },
      );
      if (held && step.percent >= 1) handOver(input);
    }, 400);

    return () => clearTimeout(next);
  }, [step, set, handOver]);

  const offered = undoOffered(ui);

  // A frame opened with Undo already on it keeps it, so it can be compared; one pressed here runs out.
  useEffect(() => {
    if (!offered || ui.undo === seededUndo) return;
    const gone = setTimeout(() => {
      const held = document.activeElement?.closest('.st-bar') != null;

      set((now) => (now.undo === ui.undo ? undoGone(now) : now));
      if (held) handOver(input);
    }, UNDO_MS);

    return () => clearTimeout(gone);
  }, [offered, ui.undo, seededUndo, set, handOver]);

  if (shared == null || !open || floor == null || step == null) return null;
  const sized = ui.plan.room != null;
  const answered = step.at === 'proposed' || step.at === 'nothingSeen';
  const file = floor.proposal?.file ?? (step.at === 'nothingSeen' ? step.file : GOOD);

  const free = canPropose(ui);

  const restart = () => {
    set(startedAgain);
    if (free) focusInput();
  };
  const send = () => {
    if (typed.trim() === '') return;
    setTyped('');
    tell(FP.questionOnly);
  };

  const close = () => {
    flushSync(() => shared.setOpen(false));
    shared.returnTo?.focus();
  };

  return (
    <aside className="ap sa is-docked" aria-labelledby={titleId} inert={inert}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <Sparkle size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {AW.assistant}
          </h2>
          <p className="ap-knows">{AW.knows(eventName, 'Seating')}</p>
        </div>
        {answered && !offered && (
          <button type="button" className="ap-text" onClick={restart}>
            {AW.startAgain}
          </button>
        )}
        <button type="button" className="ap-close" aria-label={AW.close} onClick={close}>
          <Glyph name="clear" size={20} weight={2.2} />
        </button>
      </header>
      <div className="ap-body" ref={body}>
        <p className="ap-ai">
          <Glyph name="info" size={18} weight={2.2} />
          <span>{AW.aiLine}</span>
        </p>
        {!floor.manage && <p className="ap-explains">{AW.explainsOnly}</p>}
        {floor.manage && !sized && (
          <p className="sa-instead">
            <Glyph name="info" size={18} weight={2.2} />
            <span>{FP.sizeFirst}</span>
          </p>
        )}
        {floor.manage && sized && !answered && free && (
          <AskCard floor={floor} go={go} tell={tell} />
        )}
        {answered && (
          <ol className="ap-talk" aria-label={AW.assistant}>
            <li className="ap-turn">
              <p className="ap-question">
                <span className="visually-hidden">{AW.you}: </span>
                {psay(FP.asked, { file: file.name })}
              </p>
              <div className="ap-answer">
                <span className="visually-hidden">{AW.answer}: </span>
                {step.at === 'proposed' ? (
                  <ProposalCard floor={floor} />
                ) : (
                  <>
                    <p>{psay(FP.nothingSeen, { file: file.name })}</p>
                    <p className="fp-cost">
                      {chargedWords(creditsCharged(0, floor.allowance.credits))}
                    </p>
                  </>
                )}
                <p className="ap-looked">
                  <span className="ap-looked-label">{AW.lookedAt}</span> {file.name}
                  <span aria-hidden="true">{' · '}</span>
                  <span className="visually-hidden">, </span>
                  Main hall
                </p>
              </div>
            </li>
          </ol>
        )}
      </div>
      <footer className="ap-foot">
        {answered && free && spent(floor.allowance) && (
          <div className="fp-short">
            <Short floor={floor} tell={tell} />
          </div>
        )}
        {answered && free && !spent(floor.allowance) && (
          <div className="sa-chips">
            <div className="sa-chip-row">
              <button
                type="button"
                className="sa-chip"
                onClick={() => {
                  set(proposalCleared);
                  handOver(cardStart);
                }}
              >
                <Sparkle size={14} />
                {FP.title}
              </button>
            </div>
            <Cost floor={floor} className="sa-cost" />
          </div>
        )}
        {floor.question != null && (
          <div className="ap-notice" role="alert">
            <Glyph name="alert" size={18} weight={2.2} />
            <p>{AW.failed}</p>
            <button
              type="button"
              className="ap-pill is-secondary"
              onClick={() => tell(FP.questionOnly)}
            >
              {AW.tryAgain}
            </button>
          </div>
        )}
        <form
          className="ap-form"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <textarea
            className="ap-input"
            aria-label={AW.input}
            placeholder={AW.input}
            rows={2}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
          />
          <button type="submit" className="ap-pill is-primary" disabled={typed.trim() === ''}>
            {AW.ask}
          </button>
        </form>
      </footer>
    </aside>
  );
}
