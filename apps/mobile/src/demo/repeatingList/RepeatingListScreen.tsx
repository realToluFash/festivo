import type { Language } from '../replyBy/replyByWords.ts';
import { CompanionsPage } from './CompanionsPage.tsx';
import { HostsPage } from './HostsPage.tsx';
import type { ListKind, ListState } from './repeatingListRules.ts';

export function RepeatingListScreen({
  kind,
  state,
  language,
}: {
  kind: ListKind;
  state: ListState;
  language: Language;
}) {
  const Page = kind === 'hosts' ? HostsPage : CompanionsPage;

  return <Page state={state} language={language} />;
}
