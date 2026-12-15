import { type FloorGuest, listFormat } from '@soirely/domain';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';

/** A guest's flag in words with its icon, never colour alone (WCAG 2.2 §1.4.1). */
export function FlagLine({ guest }: { guest: Pick<FloorGuest, 'flags'> }) {
  const { t } = useTranslation();
  const { allergens, allergenOther, diet, dietOther } = guest.flags;
  const other = allergenOther == null || allergenOther === '' ? null : allergenOther;
  const words = [
    ...allergens
      .filter((code) => code !== 'other' || other == null)
      .map((code) => t(`guestNeeds.allergyName.${code}`)),
    ...(other == null ? [] : [t('guestNeeds.otherAllergyOf', { what: other })]),
    ...diet.map((code) => t(`guestNeeds.dietName.${code}`)),
    ...(dietOther == null ? [] : [dietOther]),
  ];
  if (words.length === 0) return null;

  return (
    <span className="rk-flag">
      <Glyph name="flag" size={14} />
      {listFormat(dateLocale(), { type: 'unit', style: 'short' }).format(words)}
    </span>
  );
}
