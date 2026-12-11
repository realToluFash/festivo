import type { SingleSignOnPage } from '@soirely/api-client';
import { type SsoStatusView, ssoStatusView } from '@soirely/domain';
import type { TFunction } from 'i18next';

export const SINGLE_SIGN_ON = '/app/settings/sign-in-rules/single-sign-on';

export type Status = Omit<SsoStatusView, 'word' | 'lines'> & { word: string; lines: string[] };

export function ssoStatus(
  page: SingleSignOnPage,
  running: boolean,
  named: { organisation: string; domains: string },
  t: TFunction,
): Status | null {
  const view = ssoStatusView(page, running, named);

  return view == null
    ? null
    : {
        ...view,
        word: t(view.word),
        lines: view.lines.map((line) => ('text' in line ? line.text : t(line.key, line.values))),
      };
}
