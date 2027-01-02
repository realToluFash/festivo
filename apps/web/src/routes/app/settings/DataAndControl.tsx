import {
  type AssistantSwitch,
  type EmailDomainsPage,
  type GuestDataRetentionPage,
  type Membership,
  type OrganisationExportPage,
} from '@soirely/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { DrawnGlyph, LockTag, PageLoading } from '../../../components/DataControlParts.tsx';
import { EnterpriseLockStep } from '../../../components/EnterpriseLockStep.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import {
  Card,
  CardStep,
  Chevron,
  DeskPage,
  Head,
  OnCard,
  RowWords,
  Says,
  Tag,
  TextAction,
  TitleRow,
} from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { focusWhenFree, useDeskLayers } from '../../../layers.ts';
import { can, useSession } from '../../../session.ts';
import { Forbidden } from '../Forbidden.tsx';
import { AssistantRow } from './AssistantRow.tsx';
import { AUDIT_LOG } from './AuditLog.tsx';
import { guestDataRow } from './deleteGuestData.ts';
import { DELETE_GUEST_DATA } from './DeleteGuestData.tsx';
import { domainsRow, hubCard } from './emailDomains.ts';
import { EMAIL_DOMAINS } from './EmailDomains.tsx';
import { exportRow, saveArchive } from './exportAllData.ts';
import { DATA_AND_CONTROL } from './ExportAllData.tsx';
import { GUEST_REQUEST } from './GuestRequest.tsx';
import { useAssistantSwitch } from './useAssistantSwitch.ts';
import { useEmailDomains } from './useEmailDomains.ts';
import { useGuestDataRetention } from './useGuestDataRetention.ts';
import { useOrganisationExport } from './useOrganisationExport.ts';
import '../../../components/SettingsParts.css';

/** Settings › Data and control at a desk, in B · One place (sc-612): a card with the soonest step that asks something of the reader, or that nothing does (ux #68069), then a row per job. */
export function DataAndControl() {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!can(session, 'organisation.manage')) return <Forbidden />;

  return <Hub key={organisation.id} organisation={organisation} />;
}

function Hub({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const { layers, covered, setHost } = useDeskLayers();
  const title = useRef<HTMLHeadingElement>(null);
  const [both, setBoth] = useState(false);
  const exported = useOrganisationExport(organisation.id, title, both);
  const domains = useEmailDomains(organisation.id, title, both);
  const guestData = useGuestDataRetention(organisation.id, title, both);
  const assistant = useAssistantSwitch(organisation.id, title, both);
  const bothNow =
    exported.load.kind === 'loaded' &&
    domains.load.kind === 'loaded' &&
    guestData.load.kind === 'loaded' &&
    assistant.load.kind === 'loaded';
  if (bothNow !== both) setBoth(bothNow);
  const failed =
    exported.load.kind === 'failed' ||
    domains.load.kind === 'failed' ||
    guestData.load.kind === 'failed' ||
    assistant.load.kind === 'failed';
  const reload = () => {
    exported.reload();
    domains.reload();
    guestData.reload();
    assistant.reload();
  };

  return (
    <DeskPage layers={layers}>
      <div className="desk-column" inert={covered}>
        {(exported.refreshing ||
          domains.refreshing ||
          guestData.refreshing ||
          assistant.refreshing) && <Refreshing />}
        <TitleRow title={t('dataControl.title')} titleRef={title} />
        {!failed &&
          (exported.load.kind === 'loading' ||
            domains.load.kind === 'loading' ||
            guestData.load.kind === 'loading' ||
            assistant.load.kind === 'loading') && <PageLoading words={t('dataControl.loading')} />}
        {failed && (
          <div className="desk-failed" role="alert">
            <h2>{t('dataControl.failed')}</h2>
            <p className="desk-line">{t('dataControl.failedLine')}</p>
            <TextAction label={t('dataControl.tryAgain')} onClick={reload} />
          </div>
        )}
        {exported.load.kind === 'loaded' &&
          domains.load.kind === 'loaded' &&
          guestData.load.kind === 'loaded' &&
          assistant.load.kind === 'loaded' && (
            <Loaded
              page={exported.load.page}
              domains={domains.load.page}
              guestData={guestData.load.page}
              assistant={assistant.load.page}
              organisation={organisation}
              onDownloaded={exported.reload}
            />
          )}
      </div>
      <div ref={setHost} className="desk-layers" />
    </DeskPage>
  );
}

function Loaded({
  page,
  domains,
  guestData,
  assistant,
  organisation,
  onDownloaded,
}: {
  page: OrganisationExportPage;
  domains: EmailDomainsPage;
  guestData: GuestDataRetentionPage;
  assistant: AssistantSwitch;
  organisation: Membership;
  onDownloaded: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const said = useRef<HTMLDivElement>(null);
  const row = exportRow(t, page, organisation.name);
  const domainsLine = domainsRow(t, domains, organisation.name);
  const guestDataLine = guestDataRow(t, guestData);
  const exported = page.export;
  const ask = hubCard(t, page, domains, guestData, organisation.name, currentLocale());

  async function download(exportId: string): Promise<void> {
    setBusy(true);

    try {
      saveArchive(await api.downloadOrganisationExport(organisation.id, exportId));
    } catch {
      // Used or ended since the page loaded: asking again shows which.
    } finally {
      setBusy(false);
      onDownloaded();
      focusWhenFree(() => said.current);
    }
  }

  return (
    <>
      <Card>
        <div ref={said} className="desk-said-lines" tabIndex={-1} aria-live="polite">
          <Says>{ask.says}</Says>
          {ask.line != null && <OnCard>{ask.line}</OnCard>}
        </div>
        {ask.does === 'enterprise' && <EnterpriseLockStep page="data_and_control" />}
        {ask.does === 'download' && exported != null && (
          <CardStep
            label={t('exportAllData.download')}
            busy={busy}
            onClick={() => void download(exported.id)}
          />
        )}
        {ask.does === 'prove' && (
          <CardStep
            label={t('emailDomains.prove')}
            onClick={() => void navigate(`${EMAIL_DOMAINS}?prove`)}
          />
        )}
        {ask.does === 'checkRun' && (
          <CardStep
            label={t('dataControl.checkRun', { count: ask.count })}
            onClick={() => void navigate(DELETE_GUEST_DATA)}
          />
        )}
        {ask.does === 'record' && (
          <CardStep
            label={t('emailDomains.seeRecord')}
            onClick={() =>
              void navigate(`${EMAIL_DOMAINS}?${new URLSearchParams({ record: ask.domain })}`)
            }
          />
        )}
      </Card>
      <section className="desk-block">
        <Head title={t('dataControl.control')} />
        <ul className="desk-rows dc-led">
          <li>
            <Link className="desk-row dc-row" to={EMAIL_DOMAINS}>
              <span className="dc-lead" aria-hidden="true">
                <Glyph name="globe" size={22} />
              </span>
              <RowWords
                title={t('emailDomains.title')}
                tag={domainsLine.locked && <LockTag word={t('dataControl.enterprise')} />}
                lines={[domainsLine.line]}
              />
              <Chevron />
            </Link>
          </li>
          <li>
            <Link className="desk-row dc-row" to={AUDIT_LOG}>
              <span className="dc-lead" aria-hidden="true">
                <DrawnGlyph name="history" />
              </span>
              <RowWords
                title={t('auditLog.title')}
                tag={
                  domains.plan !== 'enterprise' && <LockTag word={t('dataControl.enterprise')} />
                }
                lines={[t('dataControl.auditLine')]}
              />
              <Chevron />
            </Link>
          </li>
          <AssistantRow
            key={`${assistant.on}-${assistant.ownerChanges}-${assistant.notOfferedIn}`}
            organisationId={organisation.id}
            page={assistant}
          />
        </ul>
      </section>
      <section className="desk-block">
        <Head title={t('dataControl.data')} />
        <ul className="desk-rows dc-led">
          <li>
            <Link className="desk-row dc-row" to={`${DATA_AND_CONTROL}/export`}>
              <span className="dc-lead" aria-hidden="true">
                <DrawnGlyph name="download" />
              </span>
              <RowWords
                title={t('exportAllData.title')}
                tag={row.ready && <Tag kind="yes" word={t('dataControl.ready')} />}
                lines={[row.line]}
              />
              <Chevron />
            </Link>
          </li>
          <li>
            <Link className="desk-row dc-row" to={DELETE_GUEST_DATA}>
              <span className="dc-lead" aria-hidden="true">
                <DrawnGlyph name="schedule" />
              </span>
              <RowWords
                title={t('guestData.title')}
                tag={guestDataLine.locked && <LockTag word={t('dataControl.enterprise')} />}
                lines={[guestDataLine.line]}
              />
              <Chevron />
            </Link>
          </li>
          <li>
            <Link className="desk-row dc-row" to={GUEST_REQUEST}>
              <span className="dc-lead" aria-hidden="true">
                <Glyph name="users" size={22} />
              </span>
              <RowWords
                title={t('guestRequest.title')}
                lines={[t('dataControl.guestRequestLine')]}
              />
              <Chevron />
            </Link>
          </li>
        </ul>
      </section>
    </>
  );
}
