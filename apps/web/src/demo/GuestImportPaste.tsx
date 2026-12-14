import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { FILTERS, IW, type Filter, type PasteBox, type Pasted } from './guestImport.ts';
import {
  CHECKS,
  type Issue,
  type PasteLike,
  type PasteRow,
  PW,
  TWO_NUMBERS,
  WORKED,
  doneLine,
  dropped,
  issueFix,
  issuesOf,
  likePasteOffer,
  longList,
  needsLook,
  shownPaste,
} from './pasteList.ts';

export type HeadingRef = RefObject<HTMLHeadingElement | null>;

export function StepHead({
  heading,
  title,
  line,
  children,
}: {
  heading: HeadingRef;
  title: string;
  line?: string;
  children?: ReactNode;
}) {
  return (
    <header className="gi-head">
      <h1 ref={heading} className="gs-title" tabIndex={-1}>
        {title}
      </h1>
      {line != null && <p className="desk-line">{line}</p>}
      {children}
    </header>
  );
}

/** sc-171854: Paste the list, under the drop area once Or paste a list is pressed; focus goes into the box. */
export function PasteListBox({
  box,
  focusBox,
  onText,
  onRead,
  onFile,
}: {
  box: PasteBox;
  focusBox: boolean;
  onText: (text: string) => void;
  onRead: () => void;
  onFile: () => void;
}) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const nothing = box.problem?.kind === 'nothing';

  useEffect(() => {
    if (focusBox) area.current?.focus();
  }, [focusBox]);

  return (
    <div className="desk-field gi-paste">
      <label htmlFor={id} className="desk-label gs-label">
        {PW.label}
      </label>
      <div className={nothing ? 'desk-box gi-paste-box is-wrong' : 'desk-box gi-paste-box'}>
        <textarea
          ref={area}
          id={id}
          className="gi-paste-text"
          rows={9}
          value={box.text}
          spellCheck={false}
          aria-invalid={nothing}
          aria-describedby={nothing ? `${id}-error ${id}-hint` : `${id}-hint`}
          onChange={(event) => onText(event.target.value)}
        />
      </div>
      {nothing && (
        <p id={`${id}-error`} className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {PW.nothing}
        </p>
      )}
      <p id={`${id}-hint`} className="desk-help">
        {PW.hint}
      </p>
      <div className="gi-foot">
        <button type="button" className="desk-text" onClick={onFile}>
          {PW.useFile}
        </button>
        <button
          type="button"
          className="gs-pill is-primary gi-pill"
          onClick={() => {
            onRead();
            area.current?.focus();
          }}
        >
          {PW.read}
        </button>
      </div>
      <div className="gi-demo-only">
        <p>In the demo only: what to paste. Nothing is read from your clipboard.</p>
        <div className="gi-demo-pills">
          {(
            [
              ['The worked example', WORKED],
              ['With Aunty Bisi’s two numbers', TWO_NUMBERS],
              ['Rows to check', CHECKS],
              ['5,214 rows', longList(5214)],
              ['Only emoji and dashes', '🙏🏾🙏🏾\n-----'],
            ] as const
          ).map(([name, text]) => (
            <button
              key={name}
              type="button"
              className="gi-filter"
              onClick={() => {
                onText(text);
                area.current?.focus();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The refusal of a paste over 5,000 rows, above the box; the text stays. */
export function PasteTooMany({ rows }: { rows: number }) {
  return (
    <div className="gi-refused" role="alert">
      <Glyph name="alert" size={20} weight={2.2} />
      <div>
        <h2 className="gi-refused-title">{PW.tooManyTitle}</h2>
        <p className="desk-line is-ink">{PW.tooMany(rows)}</p>
        <p className="desk-line">{IW.nothing}</p>
      </div>
    </div>
  );
}

export interface PasteActs {
  onFilter: (filter: Filter) => void;
  onDecide: (row: number, part: Issue['part'] | 'row', key: string) => void;
  onUndo: (row: number, part: Issue['part'] | 'row') => void;
  onApply: (row: number) => void;
  onUndoAll: (row: number) => void;
}

/** Fix rows for a pasted list: All lists every row in line order, the fine ones with their fields and Drop this row. */
export function PasteFixStep({
  pasted,
  reopened,
  filter,
  held,
  focusRow,
  heading,
  acts,
  kept,
  onChooseAnother,
  onBack,
  onNext,
}: {
  pasted: Pasted;
  reopened: boolean;
  filter: Filter;
  held: number | null;
  focusRow: number | null;
  heading: HeadingRef;
  acts: PasteActs;
  kept: { from: string; until: string };
  onChooseAnother: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const { rows, decisions, bulks } = pasted;
  const open = rows.filter((row) => needsLook(row, decisions)).length;
  const looked = rows.filter((row) => issuesOf(row, decisions).length > 0).length;
  const shown = shownPaste(rows, decisions, filter, held);

  useEffect(() => {
    if (focusRow == null) return;
    list.current?.querySelector<HTMLElement>(`[data-row="${focusRow}"] h3`)?.focus();
  }, [focusRow]);

  return (
    <section className="gi-step-body">
      <StepHead
        heading={heading}
        title={
          open === 0
            ? IW.fixAllDecided(rows.length)
            : IW.fixTitle(open, reopened ? looked : rows.length)
        }
        line={reopened ? PW.keptLine(kept.from, kept.until) : PW.fixLine}
      >
        {reopened && (
          <button type="button" className="desk-text" onClick={onChooseAnother}>
            {PW.chooseAnother}
          </button>
        )}
      </StepHead>
      <div className="gi-filters" role="group" aria-label={IW.filtersLabel}>
        {FILTERS.map((one) => (
          <button
            key={one}
            type="button"
            className="gi-filter"
            aria-pressed={one === filter}
            onClick={() => acts.onFilter(one)}
          >
            {one === filter && <Glyph name="tick" size={14} weight={2.8} />}
            {IW.filters[one]}
            <span className="gi-filter-count">{shownPaste(rows, decisions, one).length}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="gi-nothing">{IW.nothingHere}</p>
      ) : (
        <ul ref={list} className="gi-rows">
          {shown.map((row) => (
            <PastedRowItem
              key={row.row}
              row={row}
              pasted={pasted}
              like={likePasteOffer(rows, row, decisions, bulks)}
              acts={acts}
            />
          ))}
        </ul>
      )}
      <div className="gi-foot">
        {!reopened && (
          <button type="button" className="gs-pill is-secondary gi-pill" onClick={onBack}>
            {IW.back}
          </button>
        )}
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onNext}>
          {IW.nextCreate}
        </button>
      </div>
    </section>
  );
}

function PastedRowItem({
  row,
  pasted,
  like,
  acts,
}: {
  row: PasteRow;
  pasted: Pasted;
  like: PasteLike;
  acts: PasteActs;
}) {
  const { decisions } = pasted;
  const gone = dropped(decisions, row.row);
  const issues = issuesOf(row, decisions);
  const fine = issues.length === 0;
  const open = needsLook(row, decisions);

  return (
    <li
      className={open || (fine && !gone) ? 'gi-row gi-pasted' : 'gi-row gi-pasted is-decided'}
      data-row={row.row}
    >
      <div className="gi-row-head">
        <span className="gi-row-no">{IW.row(row.row)}</span>
        <h3 className={row.name == null ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
          {row.name ?? IW.noName}
        </h3>
      </div>
      {fine && !gone && (
        <dl className="gi-fields">
          <Field term={PW.fields.name} value={row.name} />
          <Field term={PW.fields.phone} value={row.phone} />
          <Field term={PW.fields.email} value={row.email} />
          <Field term={PW.fields.companions} value={String(row.companions)} />
        </dl>
      )}
      {!gone &&
        issues.map((issue) => (
          <IssueBlock
            key={issue.part}
            row={row}
            issue={issue}
            pasted={pasted}
            like={issue.part === 'phone' ? like : null}
            acts={acts}
          />
        ))}
      <p className="gi-in-file">
        <span className="gi-in-file-word">{PW.asPasted}</span>
        <span className="gi-in-file-value">{row.lines.join('\n')}</span>
      </p>
      {gone ? (
        <div className="gi-done">
          <Glyph name="slash" size={16} weight={2.6} />
          <span>{PW.dropped}</span>
          <button type="button" className="desk-text" onClick={() => acts.onUndo(row.row, 'row')}>
            <Glyph name="undo" size={15} weight={2.4} />
            {IW.undo}
          </button>
        </div>
      ) : (
        <div className="gi-fixes">
          <button
            type="button"
            className="desk-text is-red"
            aria-label={`${PW.drop}: ${IW.row(row.row)}`}
            onClick={() => acts.onDecide(row.row, 'row', 'drop')}
          >
            {PW.drop}
          </button>
        </div>
      )}
    </li>
  );
}

function Field({ term, value }: { term: string; value: string | null }) {
  return (
    <div className="gi-field">
      <dt>{term}</dt>
      <dd className={value == null ? 'is-empty' : undefined}>{value ?? PW.empty}</dd>
    </div>
  );
}

function IssueBlock({
  row,
  issue,
  pasted,
  like,
  acts,
}: {
  row: PasteRow;
  issue: Issue;
  pasted: Pasted;
  like: PasteLike;
  acts: PasteActs;
}) {
  const done = issueFix(row, issue, pasted.decisions);

  return (
    <div className={done == null ? 'gi-issue' : 'gi-issue is-decided'}>
      <span className="gi-kind">{PW.kinds[issue.kind]}</span>
      <p className="desk-line is-ink">{issue.sentence}</p>
      {done == null ? (
        issue.fixes.length > 0 && (
          <div className="gi-fixes">
            {issue.fixes.map((fix) => (
              <button
                key={fix.key}
                type="button"
                className="gs-pill is-secondary gi-pill"
                onClick={() => acts.onDecide(row.row, issue.part, fix.key)}
              >
                {fix.label}
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="gi-done">
          <Glyph name="tick" size={16} weight={2.6} />
          <span>{doneLine(row, issue, done, pasted.decisions)}</span>
          <button
            type="button"
            className="desk-text"
            onClick={() => acts.onUndo(row.row, issue.part)}
          >
            <Glyph name="undo" size={15} weight={2.4} />
            {IW.undo}
          </button>
          {like != null && (
            <button
              type="button"
              className="desk-text gi-like"
              data-like={row.row}
              aria-label={IW.likeName(
                like.kind === 'apply' ? IW.like(like.count) : IW.undoAll(like.count),
                done.label,
              )}
              onClick={() =>
                like.kind === 'apply' ? acts.onApply(row.row) : acts.onUndoAll(row.row)
              }
            >
              <Glyph name={like.kind === 'apply' ? 'copy' : 'undo'} size={15} weight={2.4} />
              {like.kind === 'apply' ? IW.like(like.count) : IW.undoAll(like.count)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
