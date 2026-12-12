import { useEffect, useMemo, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import {
  type CourseLine,
  type NeedRow,
  type Needs,
  type OtherRow,
  DW,
  hasNeeds,
  needsOf,
  warningsOf,
} from './dietaryNeeds.ts';
import { type DietaryStart, ARRIVING, rowKey } from './dietarySample.ts';
import type { Lang } from './menuLibrary.ts';
import type { EvCourse } from './menuCourses.ts';
import './dietaryNeeds.css';

/** sc-3916 on the event's Menu: Dietary needs under the title, the top line above it, and each warned course's own warnings, all from one count. */
export interface DietaryView {
  needs: Needs;
  names: boolean;
  loading: boolean;
  /** The first read failed: no figures, so nothing warns. */
  failed: boolean;
  /** A later read failed: the last figures stay, with the time they were read. */
  staleAt: string | null;
  retrying: boolean;
  onRetry: () => void;
  open: ReadonlySet<string>;
  onToggle: (key: string) => void;
  arrived: boolean;
  onArrive: () => void;
}

const NEEDS_TITLE = 'dn-title';
const RETRY_MS = 700;

type Read = 'loading' | 'failed' | 'stale' | 'loaded';

const firstRead = (first: DietaryStart | null | undefined): Read => {
  if (first?.loading) return 'loading';
  if (first?.fails === 'first') return 'failed';
  if (first?.fails === 'refresh') return 'stale';
  return 'loaded';
};

/** The section's figures from the live menu, so a dish edited on this page changes them at once. */
export function useDietaryView(
  first: DietaryStart | null | undefined,
  courses: readonly EvCourse[],
  lang: Lang,
): DietaryView | null {
  const [people, setPeople] = useState(first?.people ?? []);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(first?.open ?? []));
  const [read, setRead] = useState<Read>(() => firstRead(first));
  const [retrying, setRetrying] = useState(false);
  const needs = useMemo(() => needsOf(people, courses, lang), [people, courses, lang]);

  useEffect(() => {
    if (!retrying) return;
    const timer = window.setTimeout(() => {
      setRead('loaded');
      setRetrying(false);
    }, RETRY_MS);

    return () => window.clearTimeout(timer);
  }, [retrying]);

  if (first == null) return null;

  return {
    needs,
    names: first.names,
    loading: read === 'loading' || (read === 'failed' && retrying),
    failed: read === 'failed' && !retrying,
    staleAt: read === 'stale' ? first.readAt : null,
    retrying,
    onRetry: () => {
      setRetrying(true);
      document.getElementById(NEEDS_TITLE)?.focus();
    },
    open,
    onToggle: (key) => {
      const next = new Set(open);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      setOpen(next);
    },
    arrived: people.includes(ARRIVING),
    onArrive: () => {
      setPeople([ARRIVING, ...people]);
      setRead('loaded');
    },
  };
}

/** The Menu's top line: how many courses have nothing for someone, and See dietary needs. */
export function DietaryTop({ view }: { view: DietaryView | null }) {
  if (view == null || view.loading || view.failed || view.needs.warned.length === 0) return null;

  return (
    <div className="dn-top">
      <Glyph name="warn" size={20} weight={2.2} />
      <p className="dn-top-words">{DW.top(view.needs.warned.length)}</p>
      <button
        type="button"
        className="dn-see"
        onClick={() => document.getElementById(NEEDS_TITLE)?.focus()}
      >
        {DW.see}
      </button>
    </div>
  );
}

export function DietarySection({ view }: { view: DietaryView | null }) {
  if (view == null) return null;
  const { needs } = view;

  return (
    <section className="desk-card dn" aria-labelledby={NEEDS_TITLE}>
      <header className="dn-head">
        <h2 id={NEEDS_TITLE} className="dn-title" tabIndex={-1}>
          {DW.title}
        </h2>
        {!view.loading && !view.failed && <p className="dn-sub">{DW.sub(needs.coming)}</p>}
      </header>
      {view.failed ? (
        <div className="dn-failed">
          <p className="dn-failed-words" role="alert">
            <Glyph name="alert" size={16} weight={2.2} />
            {DW.failed}
          </p>
          <button type="button" className="gs-pill is-secondary" onClick={view.onRetry}>
            <Glyph name="refresh" size={16} weight={2.2} />
            {DW.retry}
          </button>
        </div>
      ) : view.loading ? (
        <div className="dn-loading" aria-busy="true">
          <p className="dn-sub" role="status">
            {DW.loading}
          </p>
          {[0, 1, 2].map((one) => (
            <div key={one} className="dn-bone" aria-hidden="true" />
          ))}
        </div>
      ) : (
        <>
          <div role="status" className="dn-stale-slot">
            {view.staleAt != null && (
              <div className="dn-stale">
                <p className="dn-stale-words">
                  <Glyph name="clock" size={16} weight={2.2} />
                  {DW.stale(view.staleAt)}
                </p>
                <button
                  type="button"
                  className="gs-pill is-secondary dn-retry"
                  disabled={view.retrying}
                  aria-busy={view.retrying}
                  onClick={view.onRetry}
                >
                  {view.retrying ? (
                    <span className="dn-spin" aria-hidden="true" />
                  ) : (
                    <Glyph name="refresh" size={16} weight={2.2} />
                  )}
                  {DW.retry}
                </button>
              </div>
            )}
          </div>
          {!view.names && hasNeeds(needs) && (
            <p className="dn-counts-only">
              <Glyph name="lock" size={16} weight={2.2} />
              {DW.countsOnly}
            </p>
          )}
          {hasNeeds(needs) ? (
            <ul className="dn-rows">
              {needs.rows.map((row) => (
                <NeedItem key={rowKey(row.need)} row={row} view={view} />
              ))}
              {needs.other != null && <OtherItem other={needs.other} view={view} />}
            </ul>
          ) : (
            <p className="dn-none">{DW.none}</p>
          )}
          <div className="dn-demo-only">
            <p className="dn-demo-label">{DW.demoOnly}</p>
            <button
              type="button"
              className="gs-pill is-secondary dn-arrive"
              disabled={view.arrived}
              onClick={view.onArrive}
            >
              {DW.replyComes}
            </button>
            <p className="dn-sub">{DW.replyNote}</p>
          </div>
        </>
      )}
    </section>
  );
}

const domId = (key: string) => key.replace(':', '-');

function NamesButton({ id, row, view }: { id: string; row: string; view: DietaryView }) {
  const open = view.open.has(id);
  const verb = open ? DW.hideNames : DW.showNames;

  return (
    <button
      type="button"
      className="gs-pill is-secondary dn-names-button"
      aria-expanded={open}
      aria-controls={`dn-names-${domId(id)}`}
      aria-label={DW.namesOf(verb, row)}
      onClick={() => view.onToggle(id)}
    >
      <Glyph name={open ? 'chevup' : 'chevdown'} size={16} weight={2.4} />
      {verb}
    </button>
  );
}

function NeedItem({ row, view }: { row: NeedRow; view: DietaryView }) {
  const key = rowKey(row.need);
  const words = DW.need(row.count, row.words);

  return (
    <li className="dn-row">
      <div className="dn-row-head">
        <span className={`dn-kind is-${row.need.kind}`}>
          {row.need.kind === 'allergy' ? <Glyph name="alert" size={14} weight={2.6} /> : <Leaf />}
          {row.need.kind === 'allergy' ? DW.allergy : DW.diet}
        </span>
        <p className="dn-need">{words}</p>
        {view.names && <NamesButton id={key} row={words} view={view} />}
      </div>
      {view.names && (
        <ul id={`dn-names-${domId(key)}`} className="dn-names" hidden={!view.open.has(key)}>
          {row.names.map((name, index) => (
            <li key={index}>{name}</li>
          ))}
        </ul>
      )}
      {row.lines.length > 0 && (
        <ul className="dn-lines">
          {row.lines.map((line) => (
            <Line key={line.courseId} line={line} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Line({ line }: { line: CourseLine }) {
  if (line.kind === 'warn')
    return (
      <li className="dn-line is-warn">
        <Glyph name="warn" size={18} weight={2.2} />
        <span>{line.words}</span>
      </li>
    );

  const same = line.kind === 'same';
  const ok = same ? line.suits : true;

  return (
    <li className={same ? 'dn-line is-same' : 'dn-line'}>
      <span className={ok ? 'dn-mark is-ok' : 'dn-mark is-not'} aria-hidden="true">
        <Glyph name={ok ? 'tick' : 'clear'} size={12} weight={3} />
      </span>
      <span>
        <span className="dn-line-course">{line.course}</span>
        {same ? line.words : DW.suits(line.dishes)}
      </span>
    </li>
  );
}

function OtherItem({ other, view }: { other: OtherRow; view: DietaryView }) {
  const words = DW.other(other.count);

  return (
    <li className="dn-row is-other">
      <div className="dn-row-head">
        <p className="dn-need">{words}</p>
        {view.names && <NamesButton id="other" row={words} view={view} />}
      </div>
      <p className="dn-sub">{DW.notChecked}</p>
      {view.names && (
        <ul id="dn-names-other" className="dn-names" hidden={!view.open.has('other')}>
          {other.people.map((one, index) => (
            <li key={index}>
              <span className="dn-line-course">{one.name}</span>
              {one.words.join('; ')}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** A warned course's own warnings, on its card on the Menu. */
export function CourseWarnings({ view, courseId }: { view: DietaryView | null; courseId: string }) {
  if (view == null || view.loading || view.failed) return null;
  const warnings = warningsOf(view.needs, courseId);
  if (warnings.length === 0) return null;

  return (
    <ul className="dn-course-warns">
      {warnings.map((words) => (
        <li key={words} className="dn-line is-warn">
          <Glyph name="warn" size={18} weight={2.2} />
          <span>{words}</span>
        </li>
      ))}
    </ul>
  );
}

function Leaf() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" className="dn-leaf">
      <path
        d="M3 13c0-6 3.5-9.5 10-10-.3 6.5-4 10-10 10Zm0 0 5-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
