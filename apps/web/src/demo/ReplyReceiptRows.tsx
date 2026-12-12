import { Glyph } from '../components/Glyph.tsx';
import { RowWords } from '../components/SettingsParts.tsx';
import { NotBuilt } from './EventParts.tsx';
import { IconLead } from './GuestsParts.tsx';
import {
  RECEIPT_WORDS,
  type Receipt,
  type ReceiptMark,
  type RowLang,
  receiptLines,
} from './replyReceiptRows.ts';
import './replyReceiptRows.css';

export const RECEIPT_NOT_BUILT = 'AC, not yet built · sc-4328';

/** sc-4328: one "Reply received" row per receipt, newest first, under the answer row. No action, no answer, no credits. */
export function ReceiptRows({
  receipts,
  lang = 'en',
}: {
  receipts: readonly Receipt[];
  lang?: RowLang | undefined;
}) {
  const title = RECEIPT_WORDS[lang].title;

  return receiptLines(receipts, lang).map((one) => (
    <li key={one.id} className="desk-row rr-row" lang={lang === 'en' ? undefined : lang}>
      <IconLead name="mail" />
      <span className="rr-row-words">
        <RowWords
          title={title}
          lines={[
            <span key="state" className="rr-row-state">
              <StateMark mark={one.mark} />
              {one.line}
            </span>,
            ...(one.why == null ? [] : [one.why]),
          ]}
        />
        <NotBuilt words={RECEIPT_NOT_BUILT} />
      </span>
    </li>
  ));
}

/** sc-3942's shapes, always beside the word: filled with a tick, half filled, a ring with a cross, a square with a bar. */
function StateMark({ mark }: { mark: ReceiptMark }) {
  switch (mark) {
    case 'delivered':
      return (
        <span className="rr-mark is-delivered" aria-hidden="true">
          <Glyph name="tick" size={8} weight={3.6} />
        </span>
      );
    case 'bounced':
      return (
        <span className="rr-mark is-bounced" aria-hidden="true">
          <Glyph name="clear" size={8} weight={3.4} />
        </span>
      );
    default:
      return <span className={`rr-mark is-${mark}`} aria-hidden="true" />;
  }
}
