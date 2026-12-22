import { ApiError, type AssistantSwitch } from '@soirely/api-client';
import { countryChoices } from '@soirely/domain';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { currentLocale } from '../../../i18n/index.ts';
import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { StatusLine } from '../../../components/DataControlParts.tsx';
import { Switch } from '../../../components/GeneralParts.tsx';
import { savingSwitch, switchPressed, switchSettled } from '../../../components/savingSwitch.ts';
import { RowWords, Tag } from '../../../components/SettingsParts.tsx';

/** Control › Assistant (sc-3991), on every plan; where Anthropic does not serve the organisation's country (sc-159250), Off with the reason and no switch, for everyone. */
export function AssistantRow({
  organisationId,
  page,
}: {
  organisationId: string;
  page: AssistantSwitch;
}) {
  return page.notOfferedIn == null ? (
    <AssistantSwitchRow organisationId={organisationId} page={page} />
  ) : (
    <NotOfferedRow country={page.notOfferedIn} />
  );
}

/** The saved switch is not shown: it comes back as the owner left it once the country is served. */
function NotOfferedRow({ country }: { country: string }) {
  const { t } = useTranslation();
  const name =
    countryChoices(currentLocale()).find(({ code }) => code === country)?.name ?? country;

  return (
    <li>
      <div className="desk-row">
        <span className="dc-lead" aria-hidden="true">
          <AssistantMark size={22} />
        </span>
        <RowWords
          title={t('dataControl.assistantTitle')}
          lines={[t('dataControl.assistantNotOffered', { country: name })]}
        />
        <Tag kind="ended" word={t('dataControl.assistantOff')} />
      </div>
    </li>
  );
}

/** An Owner's switch, saved at once and usable while it saves, the last flip the one saved; anyone else reads it. The row opens nothing. */
function AssistantSwitchRow({
  organisationId,
  page,
}: {
  organisationId: string;
  page: AssistantSwitch;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [save, setSave] = useState(() => savingSwitch(page.on, page.ownerChanges));
  const [refused, setRefused] = useState(false);
  const sending = useRef(false);
  const wanted = useRef<boolean | null>(null);
  const told = [`${id}-line`, save.failed ? `${id}-failed` : null].filter(Boolean).join(' ');

  async function send(on: boolean): Promise<void> {
    sending.current = true;

    try {
      const answer = await api.setAssistant(organisationId, on);
      const next = wanted.current;
      wanted.current = null;

      if (next != null && next !== answer.on) {
        setSave((now) => ({ ...now, saved: answer.on }));
        await send(next);
        return;
      }

      sending.current = false;
      setSave((now) => switchSettled(now, { saved: answer.on }));
    } catch (error) {
      sending.current = false;
      wanted.current = null;

      if (error instanceof ApiError && error.is('owner_required')) {
        setRefused(true);
        setSave((now) => switchSettled(now, 'refused'));
      } else {
        setSave((now) => switchSettled(now, 'failed'));
      }
    }
  }

  function press(next: boolean): void {
    setSave((now) => switchPressed(now, next, { lock: false }));

    if (sending.current) wanted.current = next;
    else void send(next);
  }

  const words = { on: t('dataControl.assistantOn'), off: t('dataControl.assistantOff') };

  return (
    <li>
      <div className="desk-row">
        <span className="dc-lead" aria-hidden="true">
          <AssistantMark size={22} />
        </span>
        <RowWords
          title={t('dataControl.assistantTitle')}
          lines={[
            <span key="line" id={`${id}-line`}>
              {t('dataControl.assistantLine')}
            </span>,
            ...(save.canChange ? [] : [t('dataControl.assistantOwnerOnly')]),
          ]}
        />
        {save.canChange ? (
          <Switch
            on={save.shown}
            label={t('dataControl.assistantTitle')}
            words={words}
            told={told}
            onChange={press}
          />
        ) : (
          <Tag kind={save.shown ? 'yes' : 'ended'} word={save.shown ? words.on : words.off} />
        )}
      </div>
      <div className="dc-assistant-said" aria-live="polite">
        {save.failed && (
          <StatusLine kind="refused" id={`${id}-failed`} inLiveRegion>
            {save.saved ? t('dataControl.assistantFailedOn') : t('dataControl.assistantFailedOff')}
          </StatusLine>
        )}
        {refused && <p className="visually-hidden">{t('dataControl.assistantOwnerOnly')}</p>}
      </div>
    </li>
  );
}
