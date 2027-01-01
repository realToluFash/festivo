import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ApiError } from '@soirely/api-client';
import { countryName, type PrintPaper, usualPaper } from '@soirely/domain';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { useSession } from '../../../session.ts';
import { saveSheet } from './kitchenSheet.ts';

type Format = 'pdf' | 'png';
type Document = 'table-lists' | 'table-cards' | 'floor-plan' | 'who-sits-where';
type Made =
  | { kind: 'rest' }
  | { kind: 'making' }
  | { kind: 'made'; file: string }
  | { kind: 'failed'; format: Format }
  | { kind: 'refused' };

const DOCUMENTS: readonly { key: Document; name: string; line: string }[] = [
  { key: 'table-lists', name: 'lists', line: 'listsLine' },
  { key: 'table-cards', name: 'cards', line: 'cardsLine' },
  { key: 'floor-plan', name: 'floor', line: 'floorLine' },
  { key: 'who-sits-where', name: 'who', line: 'whoLine' },
];

const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'image/png': 'png',
};
const FORMAT_TYPES: Record<Format, string> = { pdf: 'application/pdf', png: 'image/png' };

function typeOfName(file: string | null): string | null {
  const extension = file?.split('.').pop()?.toLowerCase();
  return Object.entries(EXTENSIONS).find(([, one]) => one === extension)?.[0] ?? null;
}

/** Print (sc-4024, sc-5031): Paper size, opening on the size usual in the organisation's country (sc-127585), then each document with its own button; a PDF is made on the server and saved as it arrives. The panel is drawn beside `around`, not inside it, so it stacks above the canvas's empty-room hint (sc-146637). */
export function SeatingPrint({
  eventId,
  readOnly,
  around,
}: {
  eventId: string;
  readOnly: boolean;
  around: (button: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { organisation } = useSession();
  const country = organisation?.countryCode ?? '';
  const usual = usualPaper(country);
  const [paper, setPaper] = useState<PrintPaper>(usual);
  const [made, setMade] = useState<Partial<Record<Document, Made>>>({});
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    opener.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('h2')?.focus();
    const keys = (event: KeyboardEvent) => {
      const at = globalThis.document.activeElement;
      // A pressed download button is replaced while its file is made, which leaves focus on the body.
      if (event.key !== 'Escape' || (at !== globalThis.document.body && !box.current?.contains(at)))
        return;
      event.stopPropagation();
      setOpen(false);
      opener.current?.focus();
    };

    globalThis.document.addEventListener('keydown', keys);
    return () => globalThis.document.removeEventListener('keydown', keys);
  }, [open]);

  const make = (document: Document, name: string, format: Format = 'pdf') => {
    setMade((now) => ({ ...now, [document]: { kind: 'making' } }));
    api.seatingPrintPdf(eventId, document, paper, format).then(
      ({ name: file, type, bytes }) => {
        const sent = type ?? typeOfName(file) ?? FORMAT_TYPES[format];
        const saved = file ?? `${name}.${EXTENSIONS[sent] ?? format}`;
        saveSheet(bytes, saved, sent);
        setMade((now) => ({ ...now, [document]: { kind: 'made', file: saved } }));
      },
      (error: unknown) =>
        setMade((now) => ({
          ...now,
          [document]:
            error instanceof ApiError && error.is('seating_plan_too_dense')
              ? { kind: 'refused' }
              : { kind: 'failed', format },
        })),
    );
  };
  const size = (one: PrintPaper) => t(one === 'a4' ? 'seatingPrint.a4' : 'seatingPrint.letter');

  return (
    <>
      {around(
        <button
          ref={opener}
          type="button"
          className={open ? 'st-print-button is-on' : 'st-print-button'}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen(!open)}
        >
          <Glyph name="print" size={17} weight={2.1} />
          {t('seatingPrint.print')}
        </button>,
      )}
      {open && (
        <div ref={box} className="st-float st-print" role="dialog" aria-labelledby="st-print-title">
          <div className="st-print-head">
            <h2 id="st-print-title" tabIndex={-1}>
              {t('seatingPrint.print')}
            </h2>
            <button
              type="button"
              className="st-icon-button"
              aria-label={t('seatingPrint.close')}
              onClick={close}
            >
              <Glyph name="clear" size={19} weight={2.2} />
            </button>
          </div>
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
            <p className="st-line st-paper-usual">
              {t('seatingPrint.usual', {
                size: size(usual),
                organisation: organisation?.name ?? '',
                country: countryName(country, currentLocale()),
              })}
            </p>
          </fieldset>
          <ul className="st-docs">
            {DOCUMENTS.map(({ key, name, line }) => {
              const label = t(`seatingPrint.${name}`);
              const state = made[key] ?? { kind: 'rest' };

              return (
                <li key={key} className="st-doc">
                  <div className="st-doc-row">
                    <span className="st-row-words">
                      <span className="st-row-name">{label}</span>
                      <span className="st-row-line">{t(`seatingPrint.${line}`)}</span>
                    </span>
                    {state.kind === 'making' ? (
                      <span className="st-preparing" role="status">
                        <span className="st-turning" aria-hidden="true" />
                        {t('seatingPrint.preparing', { document: label })}
                      </span>
                    ) : (
                      <span className="st-doc-files">
                        <button
                          type="button"
                          className="st-pill"
                          aria-label={t('seatingPrint.download', { document: label })}
                          onClick={() => make(key, label)}
                        >
                          <Glyph name="download" size={16} weight={2.2} />
                          {t('seatingPrint.pdf')}
                        </button>
                        {key === 'floor-plan' && (
                          <button
                            type="button"
                            className="st-pill"
                            aria-label={t('seatingPrint.downloadImage', { document: label })}
                            onClick={() => make(key, label, 'png')}
                          >
                            <Glyph name="download" size={16} weight={2.2} />
                            {t('seatingPrint.png')}
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  {state.kind === 'made' && (
                    <p className="st-downloaded" role="status">
                      {t('seatingPrint.downloaded', { file: state.file })}
                    </p>
                  )}
                  {state.kind === 'refused' && (
                    <div className="st-doc-failed">
                      <p className="st-alert is-red" role="alert">
                        <Glyph name="alert" size={15} weight={2.2} />
                        <span>{t('seatingPrint.tooDense', { document: label })}</span>
                      </p>
                    </div>
                  )}
                  {state.kind === 'failed' && (
                    <div className="st-doc-failed">
                      <p className="st-alert is-red" role="alert">
                        <Glyph name="alert" size={15} weight={2.2} />
                        <span>{t('seatingPrint.failed', { document: label })}</span>
                      </p>
                      <TextAction
                        label={t('seatingPrint.tryAgain')}
                        onClick={() => make(key, label, state.format)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
