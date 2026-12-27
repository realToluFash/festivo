import type { Membership, SingleSignOnPage } from '@soirely/api-client';
import { router } from 'expo-router';
import { ssoLiveOf, ssoRowOf } from '@soirely/domain';
import { useTranslation } from 'react-i18next';

import { currentLocale } from '../i18n/index.ts';
import { SINGLE_SIGN_ON } from '../kit/singleSignOn.ts';
import { TagRow } from './DataParts.tsx';
import { Row, Section } from './Summary.tsx';

/** Single sign-on's section on Sign-in rules (sc-610): where it stands, opening its own page. */
export function SingleSignOnRow({
  page,
  organisation,
}: {
  page: SingleSignOnPage;
  organisation: Membership;
}) {
  const { t } = useTranslation();
  const { standing, word, line } = ssoRowOf(page);
  const words = {
    organisation: organisation.name,
    domains: new Intl.ListFormat(currentLocale()).format(page.domains),
    provider: (ssoLiveOf(page) ?? page.provider)?.name ?? '',
  };
  const open = () => router.push(SINGLE_SIGN_ON);

  return (
    <Section title={t('sso.title')}>
      {standing === 'free' ? (
        <TagRow
          title={t('sso.title')}
          tag={{ kind: 'lock', word: t(word) }}
          line={t(line, words)}
          opens
          onPress={open}
          testID="signInRules.sso"
        />
      ) : (
        <Row
          title={t('sso.title')}
          tag={{
            kind: standing === 'on' || standing === 'required' ? 'yes' : 'notyet',
            word: t(word),
          }}
          line={t(line, words)}
          opens
          onPress={open}
          testID="signInRules.sso"
        />
      )}
    </Section>
  );
}
