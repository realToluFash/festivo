import { type AskAgainWhen, ApiError, type GuestPage } from '@soirely/api-client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { Filled, Notice, wallDayOf } from './GuestParts.tsx';
import '../../components/SettingsParts.css';
import './askAgain.css';

type Asking = {
  pick: AskAgainWhen | null;
  saving: boolean;
  error: 'empty' | 'net' | null;
  moved: boolean;
  /** A 422 with nothing left to offer: the line takes the question's place until the page is opened again. */
  tooClose: boolean;
  /** Saved on this visit, so the line is announced; opening the page again shows it quietly. */
  live: boolean;
};

const START: Asking = {
  pick: null,
  saving: false,
  error: null,
  moved: false,
  tooClose: false,
  live: false,
};

/** sc-1363: under an answered Not sure yet, when to ask again, or what was saved; nothing when there is nothing to show. */
export function AskAgain({
  token,
  page,
  onPage,
  onFocus,
}: {
  token: string;
  page: GuestPage;
  /** The page as it now stands after a save or a refusal, and where focus goes. */
  onPage: (next: GuestPage, focus: string) => void;
  onFocus: (on: string) => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<Asking>(START);
  const ask = page.askAgain;

  if (ask == null) return null;

  if (asking.tooClose) {
    return (
      <div className="gp-again">
        <div className="gp-notice is-attention" tabIndex={-1} data-focus="askClose">
          <span className="gp-notice-mark" aria-hidden="true" />
          <p>{t(ask.replyBy ? 'guest.askAgain.tooCloseReplyBy' : 'guest.askAgain.tooClose')}</p>
        </div>
      </div>
    );
  }

  if (ask.state === 'will' || ask.state === 'wont') {
    return (
      <div className="gp-again">
        <p
          className="gp-again-saved"
          role={asking.live ? 'status' : undefined}
          tabIndex={asking.live ? -1 : undefined}
          data-focus="askSaved"
        >
          <span className="gp-again-saved-mark" aria-hidden="true">
            <Glyph name="tick" size={14} weight={3} />
          </span>
          <span>
            {ask.state === 'wont' || ask.on == null
              ? t('guest.askAgain.wont')
              : t('guest.askAgain.saved', { date: wallDayOf(ask.on) })}
          </span>
        </p>
      </div>
    );
  }

  if (ask.state !== 'question' || ask.options.length === 0) return null;
  const options = ask.options;
  const first = options[0]?.key ?? 'never';
  const empty = asking.error === 'empty';

  function pick(key: AskAgainWhen): void {
    setAsking((was) =>
      was.saving ? was : { ...was, pick: key, error: was.error === 'empty' ? null : was.error },
    );
  }

  function refused(error: unknown): void {
    if (!(error instanceof ApiError) || (error.status !== 422 && error.status !== 409)) {
      setAsking((was) => ({ ...was, saving: false, error: 'net' }));
      return;
    }

    api.guestPage(token).then(
      (next) => {
        const now = next.askAgain;

        if (error.status === 409 || now == null) {
          setAsking(START);
          onPage(next, 'greeting');
        } else if (now.state === 'question' && now.options.length > 0) {
          setAsking({ ...START, moved: true });
          onPage(next, 'askSave');
        } else {
          setAsking({ ...START, tooClose: true });
          onPage(next, 'askClose');
        }
      },
      () => setAsking((was) => ({ ...was, saving: false, error: 'net' })),
    );
  }

  function save(): void {
    if (asking.saving) return;
    if (asking.pick == null) {
      setAsking((was) => ({ ...was, error: 'empty' }));
      onFocus(`ask-${first}`);
      return;
    }

    setAsking((was) => ({ ...was, saving: true, error: null }));
    const on = options.find(({ key }) => key === asking.pick)?.on ?? null;
    api.sendAskAgain(token, asking.pick, on).then((next) => {
      setAsking({ ...START, live: true });
      onPage(next, 'askSaved');
    }, refused);
  }

  return (
    <div className="gp-again">
      {asking.moved && (
        <Notice kind="attention" alert>
          {t('guest.askAgain.moved')}
        </Notice>
      )}
      <fieldset
        className="gp-again-group"
        aria-invalid={empty || undefined}
        aria-describedby={empty ? 'gp-again-empty' : undefined}
      >
        <legend className="gp-h2 gp-again-legend">{t('guest.askAgain.question')}</legend>
        <div className="gp-again-error" role="alert" id="gp-again-empty">
          {empty && (
            <>
              <span className="gp-again-error-mark" aria-hidden="true">
                <Glyph name="clear" size={12} weight={3} />
              </span>
              <span>{t('guest.askAgain.empty')}</span>
            </>
          )}
        </div>
        {ask.options.map(({ key, on }) => {
          const chosen = asking.pick === key;

          return (
            <label
              key={key}
              className={`gp-again-row${chosen ? ' is-on' : ''}${empty ? ' is-invalid' : ''}`}
            >
              <input
                className="desk-radio"
                type="radio"
                name="gp-again"
                checked={chosen}
                data-focus={`ask-${key}`}
                onChange={() => pick(key)}
              />
              <span className="gp-again-words">
                <span className="gp-again-name">{t(`guest.askAgain.${key}`)}</span>
                {on != null && <span className="gp-sub">{wallDayOf(on)}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      {asking.error === 'net' && <Notice kind="broken">{t('guest.askAgain.notSaved')}</Notice>}
      <Filled focus="askSave" busy={asking.saving} onClick={save}>
        {t('guest.askAgain.save')}
      </Filled>
    </div>
  );
}
