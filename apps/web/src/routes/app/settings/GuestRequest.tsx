import { ApiError, type Membership, type TheirDataPage } from '@soirely/api-client';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { PageLoading } from '../../../components/DataControlParts.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { BackRow, DeskPage, Note, TitleRow } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { useDeskLayers } from '../../../layers.ts';
import { can, useSession } from '../../../session.ts';
import { Forbidden } from '../Forbidden.tsx';
import { DATA_AND_CONTROL } from './ExportAllData.tsx';
import { TheirData } from './TheirData.tsx';
import { contactFault, erasedWhen } from './theirData.ts';
import '../../../components/SettingsParts.css';
import './theirData.css';

export const GUEST_REQUEST = `${DATA_AND_CONTROL}/guest-request`;

type Answer =
  | { kind: 'blank' | 'invalid' | 'none' | 'failed' | 'finding' }
  | { kind: 'found'; contact: string; page: TheirDataPage }
  | { kind: 'erased'; at: string }
  | null;

/** Data and control › A guest’s request (sc-30193): find a guest by what they wrote from, then Their data, as /demo/settings/data-and-control/guest-request draws it. */
export function GuestRequest() {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!can(session, 'organisation.manage')) return <Forbidden />;

  return <RequestDesk key={organisation.id} organisation={organisation} />;
}

function RequestDesk({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const desk = useDeskTop();
  const { layers, covered, setHost } = useDeskLayers();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [answer, setAnswer] = useState<Answer>(null);
  const [finds, setFinds] = useState(0);
  const refused =
    answer?.kind === 'blank'
      ? t('guestRequest.blank')
      : answer?.kind === 'invalid'
        ? t('guestRequest.invalid')
        : answer?.kind === 'none'
          ? t('guestRequest.none', { organisation: organisation.name })
          : answer?.kind === 'failed'
            ? t('guestRequest.failed')
            : null;

  useEffect(() => {
    input.current?.focus();
  }, []);

  async function find(event: FormEvent): Promise<void> {
    event.preventDefault();
    const fault = contactFault(typed);

    setFinds((count) => count + 1);
    if (fault != null) {
      setAnswer({ kind: fault });
      input.current?.focus();

      return;
    }

    const contact = typed.trim();
    setAnswer({ kind: 'finding' });

    try {
      const page = await api.theirData(organisation.id, { contact });

      setAnswer(page.records.length === 0 ? { kind: 'none' } : { kind: 'found', contact, page });
    } catch (error) {
      setAnswer({
        kind:
          error instanceof ApiError && error.is('contact_required')
            ? 'blank'
            : error instanceof ApiError && error.is('contact_invalid')
              ? 'invalid'
              : 'failed',
      });
    }
    input.current?.focus();
  }

  return (
    <DeskPage layers={layers}>
      <div className="desk-column" inert={covered}>
        <BackRow
          to={t('dataControl.title')}
          onBack={() => void navigate(DATA_AND_CONTROL)}
          bell={desk.bell}
        />
        <TitleRow title={t('guestRequest.title')} underBack />
        <Note>{t('guestRequest.line')}</Note>
        <form className="desk-field" role="search" noValidate onSubmit={(e) => void find(e)}>
          <label htmlFor={id} className="desk-label">
            {t('guestRequest.field')}
          </label>
          <div className="dc-find">
            <div className={refused == null ? 'desk-box' : 'desk-box is-wrong'}>
              <input
                ref={input}
                id={id}
                type="text"
                value={typed}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={refused != null}
                aria-describedby={refused == null ? undefined : `${id}-error`}
                onChange={(event) => {
                  setTyped(event.target.value);
                  if (answer?.kind !== 'found') setAnswer(null);
                }}
              />
            </div>
            <button type="submit" className="desk-text">
              {t('guestRequest.find')}
            </button>
          </div>
          {refused != null && (
            <p id={`${id}-error`} className="desk-error" role="alert">
              <Glyph name="alert" size={15} weight={2.2} />
              {refused}
            </p>
          )}
        </form>
        {answer?.kind === 'finding' && <PageLoading words={t('guestRequest.loading')} />}
        {answer?.kind === 'erased' && (
          <p className="desk-line is-ink" role="status">
            {t('theirData.erased', {
              when: erasedWhen(t, answer.at, dateLocale(), session.timezone),
            })}
          </p>
        )}
        {answer?.kind === 'found' && (
          <TheirData
            key={finds}
            organisationId={organisation.id}
            organisation={organisation.name}
            start={{ contact: answer.contact }}
            initial={answer.page}
            onErased={(page) =>
              setAnswer({ kind: 'erased', at: page.erasedAt ?? new Date().toISOString() })
            }
          />
        )}
      </div>
      <div ref={setHost} className="desk-layers" />
    </DeskPage>
  );
}
