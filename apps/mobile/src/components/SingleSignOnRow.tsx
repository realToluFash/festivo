import type { Membership, SingleSignOnPage } from '@soirely/api-client';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { currentLocale } from '../i18n/index.ts';
import { SINGLE_SIGN_ON, liveOf, standingOf } from '../kit/singleSignOn.ts';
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
  const standing = standingOf(page);
  const words = {
    organisation: organisation.name,
    domains: new Intl.ListFormat(currentLocale()).format(page.domains),
    provider: (liveOf(page) ?? page.provider)?.name ?? '',
  };
  const open = () => router.push(SINGLE_SIGN_ON);
  const row = {
    none: ['sso.rowNone', page.domains.length === 0 ? 'sso.proveFirstLine' : 'sso.rowNoneLine'],
    saved: ['sso.rowSaved', 'sso.rowSavedLine'],
    on: ['sso.onWord', 'sso.rowOnLine'],
    required: ['sso.requiredWord', 'sso.requiredStatus'],
    free: ['sso.enterprise', 'sso.enterpriseLine'],
  } as const;
  const [word, line] = row[standing];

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
