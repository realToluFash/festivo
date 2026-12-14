import type { ImportRun } from '@soirely/api-client';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph, type GlyphName } from '../../../components/Glyph.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import { Toast } from '../../../components/Toast.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { type RunState, runState, runWhen } from './importRuns.ts';
import type { ImportRuns } from './useImportRuns.ts';
import './importRuns.css';

const STATE_GLYPH: Record<RunState['kind'], GlyphName> = {
  reversible: 'clock',
  late: 'lock',
  nothing: 'slash',
  reversed: 'undo',
};

/** Imports so far, between the first step's how-to and the drop area; absent with no runs (sc-3783). */
export function ImportsSoFar({
  runs,
  now,
  timeZone,
}: {
  runs: ImportRuns;
  now: Date;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const alert = useRef<HTMLHeadingElement>(null);
  const refused = runs.refused;

  useEffect(() => {
    if (refused == null) return;
    const timer = window.setTimeout(() => alert.current?.focus(), 0);

    return () => window.clearTimeout(timer);
  }, [refused]);

  if (runs.runs.length === 0) return null;

  return (
    <section className="ir" aria-labelledby={heading}>
      <header className="ir-head">
        <h2 id={heading} className="ir-heading">
          {t('guestImport.runs.title')}
        </h2>
        <p className="desk-line">{t('guestImport.runs.line')}</p>
      </header>
      {refused != null && (
        <div className="gi-refused" role="alert">
          <Glyph name="alert" size={20} weight={2.2} />
          <div>
            <h3 ref={alert} className="gi-refused-title" tabIndex={-1}>
              {t(`guestImport.runs.refused.${refused}.title`)}
            </h3>
            <p className="desk-line is-ink">{t(`guestImport.runs.refused.${refused}.line`)}</p>
          </div>
        </div>
      )}
      <ul className="ir-runs">
        {runs.runs.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            now={now}
            timeZone={timeZone}
            onAsk={() => runs.onAsk(run.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function RunRow({
  run,
  now,
  timeZone,
  onAsk,
}: {
  run: ImportRun;
  now: Date;
  timeZone: string;
  onAsk: () => void;
}) {
  const { t } = useTranslation();
  const title = useId();
  const state = runState(run, now);
  const at = (iso: string) => t('guestImport.runs.when', runWhen(iso, timeZone, now, dateLocale()));
  const counts = [
    t('guestImport.runs.read', { count: run.read }),
    t('guestImport.runs.created', { count: run.created }),
    ...(run.updated > 0 ? [t('guestImport.runs.updated', { count: run.updated })] : []),
    t('guestImport.runs.fixed', { count: run.fixed }),
    t('guestImport.runs.leftOut', { count: run.leftOut }),
  ];

  return (
    <li className="ir-run">
      <div className="ir-words">
        <h3 id={title} className="ir-title">
          {run.source === 'pasted'
            ? t('guestImport.paste.runTitle', {
                when: at(run.importedAt),
                list: t('guestImport.paste.runLabel'),
              })
            : t('guestImport.runs.runTitle', { when: at(run.importedAt), file: run.file })}
        </h3>
        <p className="desk-line is-ink">{counts.join(t('guestImport.runs.countsSeparator'))}</p>
        <p className="desk-line">
          {run.importedBy == null
            ? t('guestImport.runs.byFormer')
            : t('guestImport.runs.by', { name: run.importedBy })}
        </p>
        <p className={`ir-state is-${state.kind}`}>
          <Glyph name={STATE_GLYPH[state.kind]} size={16} weight={2.4} />
          <span>
            <StateWords state={state} at={at} />
          </span>
        </p>
      </div>
      {state.kind === 'reversible' && (
        <button
          type="button"
          className="gs-pill is-secondary gi-pill ir-reverse"
          data-run={run.id}
          aria-describedby={title}
          onClick={onAsk}
        >
          {t('guestImport.runs.reverse')}
        </button>
      )}
    </li>
  );
}

function StateWords({ state, at }: { state: RunState; at: (iso: string) => string }) {
  const { t } = useTranslation();

  switch (state.kind) {
    case 'reversible':
      return t(state.start ? 'guestImport.runs.untilStart' : 'guestImport.runs.until', {
        date: at(state.until.toISOString()),
      });
    case 'late':
      return t(state.start ? 'guestImport.runs.lateStart' : 'guestImport.runs.lateDays');
    case 'nothing':
      return t('guestImport.runs.nothing');
    case 'reversed': {
      const { reversal } = state;
      const date = at(reversal.at);
      const line =
        reversal.by == null
          ? t('guestImport.runs.reversedFormer', { date, count: reversal.removed })
          : t('guestImport.runs.reversed', { date, name: reversal.by, count: reversal.removed });

      return reversal.kept > 0
        ? t('guestImport.runs.reversedKept', {
            line,
            kept: t('guestImport.runs.kept', { count: reversal.kept }),
          })
        : line;
    }
  }
}

/** The dialog and the result, on the page's layer. */
export function ImportRunsLayers({ runs }: { runs: ImportRuns }) {
  const { t } = useTranslation();
  const { asking, undo } = runs;

  useEffect(() => {
    if (undo == null) return;
    const timer = window.setTimeout(() => {
      document.querySelector<HTMLElement>('.toast.is-counted [data-focus="undo"]')?.focus();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [undo]);

  return (
    <>
      {asking != null && (
        <Ask
          title={t(
            asking.source === 'pasted'
              ? 'guestImport.paste.askReverse'
              : 'guestImport.runs.askTitle',
            { file: asking.file },
          )}
          line={t('guestImport.runs.askLine', { count: asking.left })}
          keep={t('guestImport.runs.keep')}
          go={t('guestImport.runs.go')}
          busy={runs.reversing ? t('guestImport.runs.going') : undefined}
          failed={runs.failed ? t('guestImport.runs.failed') : undefined}
          keepFirst
          onKeep={runs.onKeep}
          onGo={runs.onReverse}
        >
          {asking.arrived > 0 && (
            <p>{t('guestImport.runs.askArrived', { count: asking.arrived })}</p>
          )}
        </Ask>
      )}
      {undo != null && (
        <Toast
          key={undo.removal}
          words={
            undo.kept > 0
              ? t('guestImport.runs.reversedKept', {
                  line: t('guestImport.runs.done', { count: undo.removed }),
                  kept: t('guestImport.runs.kept', { count: undo.kept }),
                })
              : t('guestImport.runs.done', { count: undo.removed })
          }
          counted={{ said: t('guestList.undoOpen') }}
          onUndo={runs.onUndo}
          onClose={runs.onGone}
        />
      )}
      {runs.told != null && <Toast key={runs.told} words={runs.told} onClose={runs.onTold} />}
    </>
  );
}
