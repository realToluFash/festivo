import { Notice } from '../../components/Notice.tsx';
import { REFUSED_WORDS } from './terms.ts';

/** sc-158263's words over the Terms line once a press that did not accept the Terms in force is refused: attention, not the failure, read out with each refusal. */
export function TermsRefused({ answer }: { answer: unknown }) {
  return <Notice tone="attention" mark="!" body={REFUSED_WORDS} answer={answer} />;
}
