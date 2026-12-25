import { tokens } from '../../theme/tokens.ts';

export type SizeState = 'saved' | 'unconfirmed';
export type DrawnAs = 'proposed' | 'app';

export const LANGUAGES = [
  { key: 'en', label: 'English' },
  { key: 'es', label: 'Español' },
  { key: 'fr', label: 'Français' },
  { key: 'pt', label: 'Português' },
] as const;

export type SizeLanguage = (typeof LANGUAGES)[number]['key'];

export const stateOf = (raw: string | undefined): SizeState =>
  raw === 'unconfirmed' ? 'unconfirmed' : 'saved';

export const drawnAsOf = (raw: string | undefined): DrawnAs => (raw === 'app' ? 'app' : 'proposed');

export const languageOf = (raw: string | undefined): SizeLanguage =>
  LANGUAGES.find(({ key }) => key === raw)?.key ?? 'en';

/** Settled on sc-203599 (Correct times recovery copy). */
export const SIZE_WORDS: Record<SizeLanguage, Record<SizeState | 'check', string>> = {
  en: {
    saved: 'The correction was saved.',
    unconfirmed: 'Could not confirm whether the correction was saved. Your changes are still here.',
    check: 'Check saved times',
  },
  es: {
    saved: 'Se ha guardado la corrección.',
    unconfirmed:
      'No se ha podido confirmar si se ha guardado la corrección. Sus cambios siguen aquí.',
    check: 'Comprobar horas guardadas',
  },
  fr: {
    saved: 'La correction a été enregistrée.',
    unconfirmed:
      'Impossible de confirmer l’enregistrement de la correction. Vos modifications sont toujours là.',
    check: 'Vérifier les heures enregistrées',
  },
  pt: {
    saved: 'A correção foi guardada.',
    unconfirmed:
      'Não foi possível confirmar se a correção foi guardada. As suas alterações continuam aqui.',
    check: 'Verificar horas guardadas',
  },
};

const NOTICE_EDGE = 1;

/** The words' width inside a notice whose mark stands above them, as at the accessibility sizes. */
export function noticeRoom(width: number): number {
  return Math.max(0, width - 2 * (tokens.spaceLg + NOTICE_EDGE));
}

/** The label's width inside the primary button. */
export function buttonRoom(width: number): number {
  return Math.max(0, width - 2 * tokens.spaceXxl);
}
