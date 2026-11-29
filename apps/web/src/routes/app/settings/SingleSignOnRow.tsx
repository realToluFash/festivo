import type { Membership, SingleSignOnPage } from '@soirely/api-client';
import { ssoLiveOf, ssoRowOf } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Head, RowWords } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { SsoMark } from './SingleSignOn.tsx';
import { SINGLE_SIGN_ON } from './singleSignOn.ts';

/** Single sign-on's section on Sign-in rules: where it stands, opening its own page. */
export function SingleSignOnRow({
  page,
  organisation,
}: {
  page: SingleSignOnPage;
  organisation: Membership;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { standing, word, line } = ssoRowOf(page);
  const domains = new Intl.ListFormat(currentLocale()).format(page.domains);
  const words = {
    organisation: organisation.name,
    domains,
    provider: (ssoLiveOf(page) ?? page.provider)?.name ?? '',
  };
  const mark = ({ none: 'grey', saved: 'grey', on: 'on', required: 'on', free: 'lock' } as const)[
    standing
  ];

  return (
    <section className="desk-block">
      <Head title={t('sso.title')} />
      <ul className="desk-rows signin-rows">
        <li>
          <button type="button" className="desk-row" onClick={() => void navigate(SINGLE_SIGN_ON)}>
            <SsoMark kind={mark} />
            <RowWords title={t(word)} lines={[t(line, words)]} />
            <span className="signin-change">
              {t(
                !page.ownerChanges
                  ? 'sso.see'
                  : standing === 'none'
                    ? 'sso.setUp'
                    : 'signInRules.change',
              )}
            </span>
          </button>
        </li>
      </ul>
    </section>
  );
}
