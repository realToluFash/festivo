import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AccountHeader } from '../../../components/AccountHeader.tsx';
import { LanguageBlock } from '../../../components/AccountParts.tsx';
import { DeleteDialogs, DeleteOrgs, DeleteSection } from '../../../components/DeleteAccount.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { useOffline } from '../../../offline.ts';
import { usePhoneWidth } from '../../../phoneWidth.ts';
import { followAccountRead, refreshAccount, useSession } from '../../../session.ts';
import { useAccountDeletion } from '../../../useAccountDeletion.ts';
import { AccountDesk } from './AccountDesk.tsx';
import { ContactsCards } from './ContactsCard.tsx';
import { NameCard } from './NameCard.tsx';
import { TimeZoneCard } from './TimeZoneCard.tsx';

/** At a desk, the desk page (sc-30411); in a phone's browser, the cards as they were. */
export function Account() {
  return usePhoneWidth() ? <PhoneAccount /> : <AccountDesk />;
}

/** Your account > Account: the name (sc-22741), the address and phone cards (sc-113), then the time zone (sc-868). */
function PhoneAccount() {
  const { t } = useTranslation();
  const session = useSession();
  const title = useRef<HTMLHeadingElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const { watch, refreshing } = useOffline({
    loaded,
    reload: () => setRefresh((n) => n + 1),
    title,
  });
  const { layers, covered, setHost } = useDeskLayers();
  const { deletion, checking, start } = useAccountDeletion();
  const host = <div ref={setHost} className="desk desk-layers" />;

  if (deletion != null && !checking && deletion.state.step.at === 'orgs')
    return (
      <LayersContext value={layers}>
        <div className="desk" inert={covered}>
          <DeleteOrgs deletion={deletion} />
        </div>
        {host}
      </LayersContext>
    );

  return (
    <LayersContext value={layers}>
      <div className="account" inert={covered}>
        <AccountHeader title={t('account.title')} email={session.email} titleRef={title} />
        {refreshing && <Refreshing />}

        <NameCard name={session.name} onSaved={() => refreshAccount()} />

        <ContactsCards
          onPrimaryChanged={() => refreshAccount()}
          watch={watch}
          refresh={refresh}
          onLoaded={setLoaded}
          onRead={followAccountRead}
        />

        <TimeZoneCard timezone={session.timezone} onSaved={() => refreshAccount()} />

        <div className="desk">
          <LanguageBlock
            onChosen={setChosen}
            said={chosen == null ? null : t('account.languageSaved', { language: chosen })}
          />
          <DeleteSection checking={checking} onOpen={start} />
        </div>
      </div>
      {host}
      {deletion != null && !checking && <DeleteDialogs deletion={deletion} />}
    </LayersContext>
  );
}
