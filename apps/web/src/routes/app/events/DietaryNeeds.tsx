import type { MenuNeeds, MenuNeedRow, NeedCourse, OtherNeeds } from '@soirely/api-client';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { useShownLanguage } from '../../../i18n/index.ts';
import {
  hasNeeds,
  needKey,
  needWords,
  orderedNeeds,
  warnedCourses,
  warningOf,
  warningsOn,
} from './dietaryNeeds.ts';
import './dietaryNeeds.css';

const TITLE = 'dn-title';

/** The Menu's top line (sc-3916): how many courses have nothing for someone. */
export function DietaryTop({ needs }: { needs: MenuNeeds | null }) {
  const { t } = useTranslation();
  const warned = needs == null ? 0 : warnedCourses(needs);
  if (warned === 0) return null;

  return (
    <div className="dn-top">
      <Glyph name="warn" size={20} weight={2.2} />
      <p className="dn-top-words">{t('dietaryNeeds.top', { count: warned })}</p>
      <button
        type="button"
        className="dn-see"
        onClick={() => document.getElementById(TITLE)?.focus()}
      >
        {t('dietaryNeeds.see')}
      </button>
    </div>
  );
}

/** Dietary needs above the courses (sc-3916); `needs` is null until they load. */
export function DietarySection({
  needs,
  failed,
  staleAt,
  retrying,
  onRetry,
  firstOpen = [],
  children,
}: {
  needs: MenuNeeds | null;
  failed: boolean;
  /** The time of the figures shown, when a later read failed. */
  staleAt: string | null;
  retrying: boolean;
  onRetry: () => void;
  firstOpen?: readonly string[];
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const language = useShownLanguage();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(firstOpen));
  const toggle = (key: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);

      return next;
    });
  const retry = () => {
    document.getElementById(TITLE)?.focus();
    onRetry();
  };

  return (
    <section className="desk-card dn" aria-labelledby={TITLE}>
      <header className="dn-head">
        <h2 id={TITLE} className="dn-title" tabIndex={-1}>
          {t('dietaryNeeds.title')}
        </h2>
        {needs != null && <p className="dn-sub">{t('dietaryNeeds.sub', { n: needs.coming })}</p>}
      </header>
      {needs == null && failed && !retrying ? (
        <div className="dn-failed">
          <p className="dn-failed-words" role="alert">
            <Glyph name="alert" size={16} weight={2.2} />
            {t('dietaryNeeds.failed')}
          </p>
          <button type="button" className="gs-pill is-secondary" onClick={retry}>
            <Glyph name="refresh" size={16} weight={2.2} />
            {t('dietaryNeeds.retry')}
          </button>
        </div>
      ) : needs == null ? (
        <div className="dn-loading" aria-busy="true">
          <p className="dn-sub" role="status">
            {t('dietaryNeeds.loading')}
          </p>
          {[0, 1, 2].map((one) => (
            <div key={one} className="dn-bone" aria-hidden="true" />
          ))}
        </div>
      ) : (
        <>
          <div role="status" className="dn-stale-slot">
            {staleAt != null && (
              <div className="dn-stale">
                <p className="dn-stale-words">
                  <Glyph name="clock" size={16} weight={2.2} />
                  {t('dietaryNeeds.stale', { time: staleAt })}
                </p>
                <button
                  type="button"
                  className="gs-pill is-secondary dn-retry"
                  disabled={retrying}
                  aria-busy={retrying}
                  onClick={retry}
                >
                  {retrying ? (
                    <span className="dn-spin" aria-hidden="true" />
                  ) : (
                    <Glyph name="refresh" size={16} weight={2.2} />
                  )}
                  {t('dietaryNeeds.retry')}
                </button>
              </div>
            )}
          </div>
          {!needs.names && hasNeeds(needs) && (
            <p className="dn-counts-only">
              <Glyph name="lock" size={16} weight={2.2} />
              {t('dietaryNeeds.countsOnly')}
            </p>
          )}
          {hasNeeds(needs) ? (
            <ul className="dn-rows">
              {orderedNeeds(t, language, needs.rows).map((row) => {
                const key = needKey(row.need);

                return (
                  <NeedItem
                    key={key}
                    id={key}
                    row={row}
                    open={open.has(key)}
                    onToggle={() => toggle(key)}
                  />
                );
              })}
              {needs.other != null && (
                <OtherItem
                  other={needs.other}
                  open={open.has('other')}
                  onToggle={() => toggle('other')}
                />
              )}
            </ul>
          ) : (
            <p className="dn-none">{t('dietaryNeeds.none')}</p>
          )}
          {children}
        </>
      )}
    </section>
  );
}

interface Opens {
  open: boolean;
  onToggle: () => void;
}

function NamesButton({ id, row, open, onToggle }: Opens & { id: string; row: string }) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className="gs-pill is-secondary dn-names-button"
      aria-expanded={open}
      aria-controls={`dn-names-${id}`}
      aria-label={t(open ? 'dietaryNeeds.hideNamesOf' : 'dietaryNeeds.showNamesOf', { row })}
      onClick={onToggle}
    >
      <Glyph name={open ? 'chevup' : 'chevdown'} size={16} weight={2.4} />
      {t(open ? 'dietaryNeeds.hideNames' : 'dietaryNeeds.showNames')}
    </button>
  );
}

function NeedItem({ id, row, open, onToggle }: Opens & { id: string; row: MenuNeedRow }) {
  const { t } = useTranslation();
  const language = useShownLanguage();
  const words = needWords(t, row);
  const allergy = row.need.kind === 'allergen';

  return (
    <li className="dn-row">
      <div className="dn-row-head">
        <span className={allergy ? 'dn-kind is-allergy' : 'dn-kind is-diet'}>
          {allergy ? <Glyph name="alert" size={14} weight={2.6} /> : <Leaf />}
          {t(allergy ? 'guestNeeds.allergy' : 'guestNeeds.diet')}
        </span>
        <p className="dn-need">{words}</p>
        {row.names != null && <NamesButton id={id} row={words} open={open} onToggle={onToggle} />}
      </div>
      {row.names != null && (
        <ul id={`dn-names-${id}`} className="dn-names" hidden={!open}>
          {[...row.names].sort(new Intl.Collator(language).compare).map((name, index) => (
            <li key={index}>{name}</li>
          ))}
        </ul>
      )}
      {row.courses.length > 0 && (
        <ul className="dn-lines">
          {row.courses.map((course) => (
            <Line key={course.course} row={row} course={course} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Warning({ words }: { words: string }) {
  return (
    <li className="dn-line is-warn">
      <Glyph name="warn" size={18} weight={2.2} />
      <span>{words}</span>
    </li>
  );
}

function Line({ row, course }: { row: MenuNeedRow; course: NeedCourse }) {
  const { t } = useTranslation();
  const warning = warningOf(t, row, course);
  if (warning != null) return <Warning words={warning} />;

  const same = course.answer === 'same';
  const ok = !same || course.suits;

  return (
    <li className={same ? 'dn-line is-same' : 'dn-line'}>
      <span className={ok ? 'dn-mark is-ok' : 'dn-mark is-not'} aria-hidden="true">
        <Glyph name={ok ? 'tick' : 'clear'} size={12} weight={3} />
      </span>
      <span>
        <span className="dn-line-course">{course.name}</span>
        {course.answer === 'same'
          ? t(course.suits ? 'dietaryNeeds.sameSuits' : 'dietaryNeeds.sameDoesNot', {
              dish: course.dish,
            })
          : t('dietaryNeeds.suits', { count: course.suits })}
      </span>
    </li>
  );
}

function OtherItem({ other, open, onToggle }: Opens & { other: OtherNeeds }) {
  const { t } = useTranslation();
  const collator = new Intl.Collator(useShownLanguage());
  const words = t('dietaryNeeds.other', { count: other.count });

  return (
    <li className="dn-row is-other">
      <div className="dn-row-head">
        <p className="dn-need">{words}</p>
        {other.people != null && (
          <NamesButton id="other" row={words} open={open} onToggle={onToggle} />
        )}
      </div>
      <p className="dn-sub">{t('dietaryNeeds.notChecked')}</p>
      {other.people != null && (
        <ul id="dn-names-other" className="dn-names" hidden={!open}>
          {[...other.people]
            .sort((a, b) => collator.compare(a.name, b.name))
            .map((one, index) => (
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
export function CourseWarnings({ needs, courseId }: { needs: MenuNeeds | null; courseId: string }) {
  const { t } = useTranslation();
  const language = useShownLanguage();
  const warnings = needs == null ? [] : warningsOn(t, language, needs, courseId);
  if (warnings.length === 0) return null;

  return (
    <ul className="dn-course-warns">
      {warnings.map((words) => (
        <Warning key={words} words={words} />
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
