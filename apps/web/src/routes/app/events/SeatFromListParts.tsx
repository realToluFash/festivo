import {
  LIST_MOST_PEOPLE,
  type ListBoxWrong,
  type ListChoices,
  listChoicesMade,
} from '@soirely/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import './guestImportPaste.css';
import './seatFromList.css';

/** The way in, directly under Auto-seat by group. */
export function SeatFromListEntry({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className="button st-auto-go"
      data-focus="list-entry"
      onClick={() => onOpen()}
    >
      {t('seatFromList.title')}
    </button>
  );
}

export function ListSteps({
  at,
  busy,
  onClose,
}: {
  at: 0 | 1;
  busy: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="gi-bar">
      <ol className="gi-steps" aria-label={t('seatFromList.steps')}>
        {[t('seatFromList.stepPaste'), t('seatFromList.stepCheck')].map((name, index) => {
          const done = index < at;
          const now = index === at;

          return (
            <li
              key={name}
              className={['gi-step', done && 'is-done', now && 'is-now'].filter(Boolean).join(' ')}
              aria-current={now ? 'step' : undefined}
            >
              <span className="gi-step-mark" aria-hidden="true">
                {done ? <Glyph name="tick" size={14} weight={3} /> : index + 1}
              </span>
              <span>{name}</span>
              {done && <span className="visually-hidden">, {t('seatFromList.stepDone')}</span>}
            </li>
          );
        })}
      </ol>
      <button
        id="sl-close"
        type="button"
        className="desk-text"
        disabled={busy}
        onClick={() => onClose()}
      >
        {t('seatFromList.close')}
      </button>
    </div>
  );
}

/** `again` is whether the text is still the one already read; null before the first read. */
export function ListBox({
  text,
  wrong,
  again,
  onText,
  onRead,
}: {
  text: string;
  wrong: ListBoxWrong | null;
  again: 'same' | 'other' | null;
  onText: (text: string) => void;
  onRead: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const max = LIST_MOST_PEOPLE;
  const words =
    wrong == null
      ? null
      : wrong.why === 'nothing'
        ? t('seatFromList.nothing')
        : wrong.why === 'tooMany'
          ? t('seatFromList.tooMany', { count: wrong.count, max })
          : t('seatFromList.columns', { count: wrong.count });
  const told = [
    words != null && `${id}-error`,
    `${id}-hint`,
    `${id}-privacy`,
    again != null && `${id}-again`,
  ];

  return (
    <section className="gi-step-body">
      <header className="gi-head">
        <h1 id="sl-title" className="gs-title" tabIndex={-1}>
          {t('seatFromList.title')}
        </h1>
        <p className="desk-line">{t('seatFromList.intro')}</p>
      </header>
      <div className="desk-field gi-paste">
        <label htmlFor="sl-box" className="desk-label gs-label">
          {t('seatFromList.label')}
        </label>
        <div className={words == null ? 'desk-box gi-paste-box' : 'desk-box gi-paste-box is-wrong'}>
          <textarea
            id="sl-box"
            className="gi-paste-text"
            rows={9}
            value={text}
            spellCheck={false}
            required
            aria-invalid={words != null}
            aria-describedby={told.filter(Boolean).join(' ')}
            onChange={(typed) => onText(typed.target.value)}
          />
        </div>
        {words != null && (
          <p id={`${id}-error`} className="desk-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {words}
          </p>
        )}
        <p id={`${id}-hint`} className="desk-help">
          {t('seatFromList.hint', { max })}
        </p>
        <p id={`${id}-privacy`} className="gi-note">
          <Glyph name="lock" size={15} weight={2.2} />
          {t('seatFromList.privacy')}
        </p>
        {again != null && (
          <p id={`${id}-again`} className="sl-again" role="status">
            {t(`seatFromList.${again}`)}
          </p>
        )}
      </div>
      <div className="gi-foot">
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onRead}>
          {t('seatFromList.read')}
        </button>
      </div>
    </section>
  );
}

export function AskToClose({
  choices,
  onKeep,
  onGo,
}: {
  choices: ListChoices;
  onKeep: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Ask
      title={t('seatFromList.askTitle')}
      line={t('seatFromList.askLine', { count: listChoicesMade(choices) })}
      keep={t('seatFromList.keep')}
      go={t('seatFromList.leave')}
      red={false}
      wraps
      onKeep={onKeep}
      onGo={onGo}
    />
  );
}
