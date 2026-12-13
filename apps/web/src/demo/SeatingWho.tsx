import {
  type Party,
  type Plan,
  SW,
  planSummary,
  readerLocale,
  sampleTray,
  say,
} from './seating.ts';
import { A4, LETTER } from './printParts.ts';
import {
  SAMPLE_PAPER_EVENT,
  type PaperEvent,
  footLineOf,
  headLineOf,
  rowsTaken,
  usePaperEvent,
} from './paperEvent.ts';
import { PaperFoot, PaperHead, Sheet } from './SeatingPrint.tsx';
import type { Paper } from './seatingSeed.ts';
import { type WhoLine, WHO_ROWS, whoPages, whoSitsWhere } from './whoSitsWhere.ts';

function WhoTable({ lines }: { lines: readonly WhoLine[] }) {
  return (
    <table className="sp-who">
      <thead>
        <tr>
          <th scope="col" className="sp-who-cell is-head is-name">
            {SW.whoName}
          </th>
          <th scope="col" className="sp-who-cell is-head">
            {SW.whoWhere}
          </th>
          <th scope="col" className="sp-who-cell is-head is-section">
            {SW.whoSection}
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => (
          <tr key={index} data-host={line.host ?? undefined}>
            <th scope="row" className="sp-who-cell">
              {line.name}
            </th>
            <td className="sp-who-cell">{line.where}</td>
            <td className="sp-who-cell is-section">{line.section}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** sc-5031's Who sits where on A4 or US Letter: the head on every page with the Seating summary's seated of coming, a line per person, the foot's file name and page. */
export function WhoDocument({
  plan,
  tray,
  paper,
}: {
  plan: Plan;
  tray: readonly Party[];
  paper: Paper;
}) {
  const event = usePaperEvent();
  const letter = paper.endsWith('Letter');
  const size = letter ? LETTER : A4;
  const lines = whoSitsWhere(plan, [...sampleTray(), ...tray], readerLocale());
  const linesOf = (one: PaperEvent) => ({
    head: headLineOf(one),
    foot: footLineOf(one, SW.whoSitsWhere),
  });
  const taken = rowsTaken(linesOf(event), linesOf(SAMPLE_PAPER_EVENT));
  const pages = whoPages(lines, WHO_ROWS[letter ? 'Letter' : 'A4'] - taken);
  const { seated, coming } = planSummary(plan, tray);
  const count = say(SW.whoSeatedOf, { seated, coming });
  const shown = paper.startsWith('whoGuests')
    ? pages.map((_, index) => index)
    : paper.startsWith('whoEnd') || paper.startsWith('whoLongWordEnd')
      ? [pages.length - 1]
      : [0];

  return (
    <>
      {shown.map((at) => {
        const page = say(SW.page, { n: at + 1, m: pages.length });

        return (
          <Sheet
            key={at}
            size={size}
            label={`${SW.whoSitsWhere}, ${page}, ${letter ? SW.letter : SW.a4}`}
          >
            <div className="sp-flow">
              <PaperHead doc={SW.whoSitsWhere} count={count} />
              <div className="sp-who-body">
                {lines.length === 0 ? (
                  <p className="sp-nobody">{SW.nobodySeated}</p>
                ) : (
                  <WhoTable lines={pages[at]!} />
                )}
              </div>
            </div>
            <PaperFoot doc={SW.whoSitsWhere} page={page} />
          </Sheet>
        );
      })}
    </>
  );
}
