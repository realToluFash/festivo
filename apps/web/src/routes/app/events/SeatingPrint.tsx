import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { saveSheet } from './kitchenSheet.ts';
import { type PrintPaper, usualPaper } from './seatingPrint.ts';

type Document = 'table-lists' | 'table-cards';
type Made =
  { kind: 'rest' } | { kind: 'making' } | { kind: 'made'; file: string } | { kind: 'failed' };

const DOCUMENTS: readonly { key: Document; name: string; line: string }[] = [
  { key: 'table-lists', name: 'lists', line: 'listsLine' },
  { key: 'table-cards', name: 'cards', line: 'cardsLine' },
];

/** Print (sc-4024): Paper size, then each document with its own button; a PDF is made on the server and saved as it arrives. */
export function SeatingPrint({ eventId, readOnly }: { eventId: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [paper, setPaper] = useState<PrintPaper>(() => usualPaper(navigator.language));
  const [usual] = useState<PrintPaper>(paper);
  const [made, setMade] = useState<Partial<Record<Document, Made>>>({});

  const make = (document: Document, name: string) => {
    setMade((now) => ({ ...now, [document]: { kind: 'making' } }));
    api.seatingPrintPdf(eventId, document, paper).then(
      ({ name: file, bytes }) => {
        const saved = file ?? `${name}.pdf`;
        saveSheet(bytes, saved);
        setMade((now) => ({ ...now, [document]: { kind: 'made', file: saved } }));
      },
      () => setMade((now) => ({ ...now, [document]: { kind: 'failed' } })),
    );
  };
  const size = (one: PrintPaper) => t(one === 'a4' ? 'seatingPrint.a4' : 'seatingPrint.letter');

  return (
    <div className="st-float st-print-wrap">
      <button
        type="button"
        className="st-seg-one st-print-open"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t('seatingPrint.print')}
      </button>
      {open && (
        <div className="st-print" role="dialog" aria-label={t('seatingPrint.print')}>
          <button
            type="button"
            className="st-icon-button"
            aria-label={t('seatingPrint.close')}
            onClick={() => setOpen(false)}
          >
            <Glyph name="clear" size={19} weight={2.2} />
          </button>
          {readOnly && <p className="st-line">{t('seatingPrint.readOnly')}</p>}
          <fieldset className="st-paper-size">
            <legend className="st-label">{t('seatingPrint.paperSize')}</legend>
            {(['a4', 'letter'] as const).map((one) => (
              <label key={one} className="st-radio">
                <input
                  type="radio"
                  name="st-paper"
                  checked={paper === one}
                  onChange={() => setPaper(one)}
                />
                {size(one)}
              </label>
            ))}
            <p className="st-line">{t('seatingPrint.usual', { size: size(usual) })}</p>
          </fieldset>
          <ul className="st-docs">
            {DOCUMENTS.map(({ key, name, line }) => {
              const label = t(`seatingPrint.${name}`);
              const state = made[key] ?? { kind: 'rest' };

              return (
                <li key={key} className="st-doc">
                  <span className="st-row-words">
                    <span className="st-row-name">{label}</span>
                    <span className="st-row-line">{t(`seatingPrint.${line}`)}</span>
                  </span>
                  {state.kind === 'making' ? (
                    <span className="st-preparing" role="status">
                      {t('seatingPrint.preparing', { document: label })}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="st-pill"
                      aria-label={t('seatingPrint.download', { document: label })}
                      onClick={() => make(key, label)}
                    >
                      {t('seatingPrint.download', { document: label })}
                    </button>
                  )}
                  {state.kind === 'made' && (
                    <p className="st-downloaded" role="status">
                      {t('seatingPrint.downloaded', { file: state.file })}
                    </p>
                  )}
                  {state.kind === 'failed' && (
                    <p className="st-alert is-red" role="alert">
                      {t('seatingPrint.failed', { document: label })}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
