import type { TFunction } from 'i18next';

export function sectionName(t: TFunction, section: { name: string } | null): string {
  return section == null || section.name === '' ? t('service.room.noSection') : section.name;
}
