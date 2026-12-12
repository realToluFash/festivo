<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Numbers\SeatingNumbers;
use App\Domain\Seating\Print\Model\Masthead;
use App\Entity\Event;
use App\Entity\SeatAssignment;
use App\Enum\Paper;
use App\Locale\SupportedLocales;
use App\Pdf\Deadline;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingTableRepository;
use Closure;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Dict;
use Psl\Html;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * Table lists, Table cards and Who sits where (sc-5031) as HTML for the PDF (sc-4024): only tables, rows, seats and guests' names are read, so nothing private can reach a page.
 *
 * @phpstan-type Place array{kind: 'table'|'row'|'seat', name: string, section: ?string, seats: int, taken: int, chairs: list<array{number: int, state: string, name: ?string}>}
 */
final readonly class SeatingPaper
{
    /** The head and foot are set unkerned and without ligatures, as InstrumentSans adds up advances: kerned, "As of …" and the event line set narrower than measured, and a head counted a line too many left a later page's first block a line low (sc-137985). */
    private const string LISTS_STYLE = <<<'CSS'
        @page { size: %s; margin: %s 36pt %s;
            @top-center { content: element(head); width: 100%%; vertical-align: top; padding-top: 30pt; }
            @bottom-center { content: element(foot); width: 100%%; vertical-align: bottom; padding-bottom: 20pt; } }
        @page :first { margin-top: 30pt; @top-center { content: none; } }
        html { font-size: 12pt; color: #000; background: #fff; }
        body { margin: 0; }
        .head { display: flex; align-items: flex-end; gap: 12pt; padding-bottom: 10pt; border-bottom: 1.5pt solid #000; }
        .head.again { position: running(head); }
        .head.first { margin-bottom: 27pt; }
        .head div { flex: 1; min-width: 0; }
        h1 { font-size: 20pt; line-height: 1.2; margin: 0; }
        .head p { margin: 0; line-height: 1.4; color: #333; overflow-wrap: anywhere; }
        .head .as-of { white-space: nowrap; }
        .head p, .running-foot { font-kerning: none; font-variant-ligatures: none; }
        .running-foot { position: running(foot); color: #333; line-height: 1.3; }
        .running-foot p { margin: 0 0 8pt; }
        .foot { display: flex; gap: 12pt; }
        .foot .file { flex: 1; min-width: 0; overflow-wrap: anywhere; }
        .foot .number { white-space: nowrap; }
        .foot .number::after { content: %s; }
        .columns { column-count: 2; column-gap: 16pt; }
        .block { border: 1.5pt solid #000; border-radius: 6pt; margin: 0 0 12pt; padding: 10pt 12pt; break-inside: avoid; }
        .block h2 { display: flex; align-items: baseline; gap: 12pt; font-size: 14pt; line-height: 1.3; margin: 0 0 6pt; padding-bottom: 6pt; border-bottom: 1pt solid #000; }
        .block .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
        .block .meta { font-size: 12pt; font-weight: 400; }
        table { width: 100%%; border-collapse: collapse; line-height: 1.55; }
        th, td { padding: 0; text-align: left; vertical-align: top; font-weight: 400; }
        th.chair { width: 22pt; padding-right: 12pt; text-align: right; }
        th.seat { width: 90pt; padding-right: 12pt; overflow-wrap: anywhere; }
        .quiet td span { display: inline-block; max-width: 100%%; transform: skewX(-14deg); }
        .empty-page { margin: 0; padding-top: 20pt; font-size: 16pt; font-weight: 600; }
        CSS;

    /** Who sits where spaced as the paperWho states draw it (sc-5031): an unseen copy of the head in the table's head keeps its room on every page, page 1's tagged head is laid over it and the margin's running copy over it after that, so later pages are page 1 again however many lines the head takes. */
    private const string WHO_STYLE = <<<'CSS'
        @page { margin-top: 30pt; }
        html { font-weight: 500; }
        h1, .head .title { font-size: 20pt; line-height: 1.2; margin: 0; font-weight: 700; letter-spacing: -0.01em; }
        .head p { font-weight: 500; }
        .head.first, .head.room { margin-bottom: 8pt; }
        .head.over { position: absolute; top: 0; left: 0; right: 0; }
        .head.room { visibility: hidden; }
        .head .as-of strong { display: block; font-weight: 700; }
        table.who { table-layout: fixed; line-height: 1.5; border-collapse: separate; border-spacing: 0; }
        .who th, .who td { padding: 1pt 8pt 1pt 0; border-bottom: 0.5pt solid #808080; font-weight: 500; overflow-wrap: anywhere; }
        .who tr { break-inside: avoid; }
        .who thead th { padding-bottom: 4pt; border-bottom: 1pt solid #000; font-weight: 700; }
        .who thead td { padding: 0; border-bottom: 0; overflow-wrap: normal; }
        .who .name { width: 52%; }
        .who .section { width: 22%; padding-right: 0; }
        .who tbody .section { color: #333; }
        CSS;

    /** Nothing on a card is a flex container: three on each of 726 cards took a third of the print (sc-153628). A name is laid out from the top of its half and then moved to its middle, as one laid out from the middle breaks onto the next page when it is tall. */
    private const string CARDS_STYLE = <<<'CSS'
        @page { size: %s; margin: 0; }
        html { font-size: 12pt; color: #000; background: #fff; }
        body { margin: 0; }
        .card { page-break-after: always; height: %s; position: relative; overflow: hidden; }
        .card:last-of-type { page-break-after: auto; }
        .face { position: absolute; left: 0; right: 0; height: 50%%; box-sizing: border-box; text-align: center; }
        .face h1 { position: absolute; top: 0; left: 10mm; right: 10mm; transform: translateY(%s) translateY(-50%%); font-size: 99pt; margin: 0; overflow-wrap: anywhere; line-height: 1.1; }
        .face h1.long { font-size: 72pt; }
        .face h1.pt64 { font-size: 64pt; }
        .face h1.pt56 { font-size: 56pt; }
        .face h1.pt48 { font-size: 48pt; }
        .face.top { top: 0; transform: rotate(180deg); }
        .face.bottom { bottom: 0; }
        .fold { position: absolute; left: 0; right: 0; top: 50%%; border-top: 1px dashed #808080; }
        .fold-word { position: absolute; right: 12pt; top: -18pt; line-height: 1; color: #595959; }
        .made { position: absolute; left: 36pt; right: 36pt; bottom: 16pt; margin: 0; line-height: 1.3; color: #333; }
        .made .file { display: block; overflow-wrap: anywhere; }
        .made .number { position: absolute; right: 0; bottom: 0; white-space: nowrap; }
        CSS;

    private const float PT_MM = 25.4 / 72;

    /** Table lists' later pages carry the head in the top margin: 30 pt above it, the 20 pt title, its event line at 12 pt on 1.4 lines, 10 pt and the 1.5 pt rule under it, and 10.9 pt to the first block, as under a two-line head; a shorter head keeps the 110 pt it always had. */
    private const float HEAD_TOP_PT = 110.0;

    private const float HEAD_FIXED_PT = 30 + 24 + 10 + 1.5 + 10.9;

    private const float HEAD_LINE_PT = 16.8;

    /** The foot sits in a 70 pt bottom margin, 20 pt above the paper's edge, under Table lists' note, as many 12 pt lines on 1.3 as it takes across the page, and its 8 pt; each line its file name takes beyond the ones that fit there raises it by a 12 pt line on 1.3. Table lists fits one in English and none where its note takes two lines, Who sits where three, so a foot that fit before keeps the page as it was (sc-137985). */
    private const float FOOT_BOTTOM_PT = 70.0;

    private const float FOOT_PADDING_PT = 20.0;

    private const float NOTE_GAP_PT = 8.0;

    private const float FOOT_LINE_PT = 15.6;

    private const int SIDES_PT = 72;

    private const int GAP_PT = 12;

    /** A table card's name prints at 99 pt up to 14 characters and 72 pt past them; one that cannot print whole on its half there takes the largest of the smaller sizes it fits, and 48 pt fits every name a table may have (sc-134110). */
    private const array CARD_NAME_PT = [99 => '', 72 => 'long', 64 => 'pt64', 56 => 'pt56', 48 => 'pt48'];

    private const float CARD_SIDE_PT = 10 / self::PT_MM;

    private const float CARD_LINE_EM = 1.1;

    /** A line holding an East Asian letter is set taller than 1.1, as its Noto Sans CJK face asks: 423 pt for five lines at 72 pt, measured in the render service on 7 Dec 2026. */
    private const float CARD_EAST_ASIAN_LINE_EM = 423 / 5 / 72;

    private const float CARD_MADE_BOTTOM_PT = 16.0;

    private const float CARD_FOLD_WORD_PT = 18.0;

    public function __construct(
        private SeatingPlanRepository $planRepository,
        private SeatingTableRepository $tableRepository,
        private SeatingRowRepository $rowRepository,
        private SeatingSeatRepository $seatRepository,
        private SeatAssignmentRepository $assignmentRepository,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private FloorPlanPaper $floorPlan,
        private WhoSitsWhere $whoSitsWhere,
        private SeatingNumbers $numbers,
    ) {
    }

    public function hasPlan(Event $event): bool
    {
        return null !== $this->planRepository->findOneForEvent($event);
    }

    /** "{event} – {document}.pdf" in the reader's language; a slash would make the name a path. */
    public function fileName(Event $event, PrintDocument $document, string $locale, string $extension = 'pdf'): string
    {
        $base = $this->translator->trans('seating_print.file', ['event' => $event->getName(), 'document' => $this->word($document->value, $locale)], 'messages', $locale);

        return Str\replace_every($base, ['/' => '-', '\\' => '-']) . '.' . $extension;
    }

    /** sc-124567: one page's own image of a Floor plan on several pages, "{event} – Floor plan – Overview.png", then "… – Part A.png" and on. */
    public function pageFileName(Event $event, string $locale, int $n): string
    {
        $page = 1 === $n ? $this->word('overview', $locale) : $this->word('part_name', $locale, ['letter' => PartedSheet::letter($n - 2)]);
        $base = $this->word('file_page', $locale, ['event' => $event->getName(), 'document' => $this->word(PrintDocument::FloorPlan->value, $locale), 'page' => $page]);

        return Str\replace_every($base, ['/' => '-', '\\' => '-']) . '.png';
    }

    public function html(Event $event, PrintDocument $document, Paper $paper, string $locale, string $extension = 'pdf', ?Deadline $deadline = null): string
    {
        $title = $this->word($document->value, $locale);
        $made = $this->word('as_of', $locale, ['at' => $this->asOf($event->getTimeZone(), $locale)]);
        $file = $this->fileName($event, $document, $locale, $extension);

        if (PrintDocument::FloorPlan === $document) {
            return $this->floorPlan->html($event, $paper, $locale, $title, $this->headLine($event, $locale), $made, $file, fn (): array => $this->widest($event, $document, $extension), 'png' === $extension ? fn (int $n): string => $this->pageFileName($event, $locale, $n) : null, $deadline);
        }

        if (PrintDocument::WhoSitsWhere === $document) {
            return $this->whoDocument($event, $paper, $locale, $title, $made, $file);
        }

        $places = $this->places($event, $locale);

        if (PrintDocument::TableCards === $document) {
            $tables = Vec\values(Vec\filter($places, static fn (array $place): bool => 'table' === $place['kind']));

            if ([] !== $tables) {
                return $this->document($event, $title, $locale, Str\format(self::CARDS_STYLE, $paper->pageSize(), $paper->cardHeight(), self::pt($paper->cardMillimetres() / 4 / self::PT_MM)), $this->cards($tables, $file . ' · ' . $made, $paper, $locale));
            }
        }

        $body = match (true) {
            PrintDocument::TableCards === $document => $this->emptyPage('no_tables', $locale),
            !Iter\any($places, static fn (array $place): bool => $place['taken'] > 0) => $this->emptyPage('nobody', $locale),
            default => $this->lists($places, $locale),
        };

        return $this->document(
            $event,
            $title,
            $locale,
            $this->listsStyle($paper, $locale, $file, $this->headTop($paper, $this->headLine($event, $locale), $made), $this->word('chairs_numbered', $locale), InstrumentSans::regular(...)),
            $this->head($event, 'again', $title, $made, $locale) . $this->foot($document, $file, $locale) . $this->head($event, 'first', $title, $made, $locale) . $body,
        );
    }

    private function whoDocument(Event $event, Paper $paper, string $locale, string $title, string $made, string $file): string
    {
        $plan = $this->planRepository->findOneForEvent($event);
        $lines = null === $plan ? [] : $this->whoSitsWhere->lines($plan, $locale);
        $people = $this->numbers->of($event)['people'];
        $count = $this->word('seated_of', $locale, ['seated' => $people['comingAndSeated'], 'coming' => $people['coming']]);
        $body = [] === $lines
            ? $this->head($event, 'first', $title, $made, $locale, $count) . $this->emptyPage('nobody', $locale)
            : $this->head($event, 'again', $title, $made, $locale, $count) . $this->head($event, 'over', $title, $made, $locale, $count) . $this->whoTable($this->head($event, 'room', $title, $made, $locale, $count), $lines, $locale);

        return $this->document(
            $event,
            $title,
            $locale,
            $this->listsStyle($paper, $locale, $file, self::HEAD_TOP_PT, '', InstrumentSans::medium(...)) . self::WHO_STYLE,
            $this->foot(PrintDocument::WhoSitsWhere, $file, $locale) . $body,
        );
    }

    /** @param Closure(string, float): float $face how wide the paper's weight sets a run: Table lists at 400, Who sits where at 500 */
    private function listsStyle(Paper $paper, string $locale, string $file, float $headTop, string $note, Closure $face): string
    {
        $width = static fn (string $run): float => $face($run, 12);
        $noteHeight = '' === $note ? 0.0 : self::FOOT_LINE_PT * LineBreaks::count($note, self::across($paper), $width) + self::NOTE_GAP_PT;
        $page = $this->word('page', $locale, ['n' => "\u{1}", 'm' => "\u{2}"]);
        $beside = self::across($paper) - $face(Str\replace_every($page, ["\u{1}" => '888', "\u{2}" => '888']), 12) - self::GAP_PT;
        $lines = LineBreaks::count($file, $beside, $width);
        $fit = Math\floor((self::FOOT_BOTTOM_PT - self::FOOT_PADDING_PT - $noteHeight) / self::FOOT_LINE_PT);
        $foot = self::FOOT_BOTTOM_PT + self::FOOT_LINE_PT * Math\maxva(0.0, $lines - $fit);

        return Str\format(self::LISTS_STYLE, $paper->pageSize(), self::pt($headTop), self::pt($foot), self::cssString($page));
    }

    /** The top margin of Table lists' later pages: the head's event line, set at 400 as "As of …" is, as many lines as it takes beside it (sc-137985). */
    private function headTop(Paper $paper, string $line, string $made): float
    {
        $beside = self::across($paper) - InstrumentSans::regular($made, 12) - self::GAP_PT;
        $lines = LineBreaks::count($line, $beside, static fn (string $run): float => InstrumentSans::regular($run, 12));

        return Math\maxva(self::HEAD_TOP_PT, self::HEAD_FIXED_PT + self::HEAD_LINE_PT * $lines);
    }

    /** @param list<array{name: string, where: string, section: ?string}> $lines */
    private function whoTable(string $head, array $lines, string $locale): string
    {
        $rows = Str\join(Vec\map($lines, static fn (array $line): string => '<tr><th class="name" scope="row">' . InstrumentSans::html($line['name']) . '</th><td>' . InstrumentSans::html($line['where']) . '</td><td class="section">' . InstrumentSans::html($line['section'] ?? '') . '</td></tr>'), '');

        return '<table class="who"><colgroup><col class="name"><col><col class="section"></colgroup><thead><tr><td colspan="3">' . $head . '</td></tr><tr><th class="name" scope="col">' . InstrumentSans::html($this->word('who_name', $locale)) . '</th><th scope="col">' . InstrumentSans::html($this->word('who_where', $locale)) . '</th><th class="section" scope="col">' . InstrumentSans::html($this->word('who_section', $locale)) . '</th></tr></thead><tbody>' . $rows . '</tbody></table>';
    }

    /** Every paper here in the house face, Noto for what it lacks (sc-132949). */
    private function document(Event $event, string $title, string $locale, string $style, string $body): string
    {
        return Str\format(
            '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s</body></html>',
            self::e($locale),
            self::e($title . ' · ' . $event->getName()),
            InstrumentSans::CSS . $style,
            $body,
        );
    }

    /** @return list<Place> every table, row and single seat in the natural order of its name as printed */
    private function places(Event $event, string $locale): array
    {
        $plan = $this->planRepository->findOneForEvent($event);

        if (null === $plan) {
            return [];
        }

        $seated = [];
        foreach ($this->assignmentRepository->findInPlan($plan) as $assignment) {
            $seated[$assignment->getPlaceId()->toRfc4122()][$assignment->getSeat()] = $this->guestName($assignment, $locale);
        }

        $places = [];
        foreach ($this->tableRepository->findInPlan($plan) as $table) {
            $places[] = $this->place('table', $table->getName(), $table->getSection()?->getName(), $table->getSeats(), $table->getUnusableSeats(), $seated[$table->getId()->toRfc4122()] ?? []);
        }
        foreach ($this->rowRepository->findInPlan($plan) as $row) {
            $places[] = $this->place('row', $this->word('row_name', $locale, ['label' => $row->getLabel()]), $row->getSection()?->getName(), $row->getSeats(), $row->getUnusableSeats(), $seated[$row->getId()->toRfc4122()] ?? []);
        }
        foreach ($this->seatRepository->findInPlan($plan) as $seat) {
            $places[] = $this->place('seat', $seat->getName(), $seat->getSection()?->getName(), 1, $seat->isUnusable() ? [1] : [], $seated[$seat->getId()->toRfc4122()] ?? []);
        }

        return Vec\sort($places, static fn (array $a, array $b): int => \strnatcasecmp($a['name'], $b['name']));
    }

    /**
     * @param list<int>            $unusable
     * @param array<int, string>   $names    guest by chair number
     * @param 'table'|'row'|'seat' $kind
     *
     * @return Place
     */
    private function place(string $kind, string $name, ?string $section, int $seats, array $unusable, array $names): array
    {
        $chairs = [];
        for ($number = 1; $number <= $seats; ++$number) {
            $chairs[] = [
                'number' => $number,
                'state' => match (true) {
                    isset($names[$number]) => 'taken',
                    Iter\contains($unusable, $number) => 'unusable',
                    default => 'empty',
                },
                'name' => $names[$number] ?? null,
            ];
        }

        return ['kind' => $kind, 'name' => $name, 'section' => $section, 'seats' => $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats)), 'taken' => Iter\count($names), 'chairs' => $chairs];
    }

    private function guestName(SeatAssignment $assignment, string $locale): string
    {
        $guest = $assignment->getGuest();

        return $guest->getFullName() ?? $this->translator->trans('seating.companion_of', ['name' => $guest->getHost()?->getFullName() ?? ''], 'messages', $locale);
    }

    /** @param 'first'|'over'|'again'|'room' $copy the render service draws a running element as an artifact, so page 1's head stays in the body, where its h1 is read once; the room's copy is never drawn, so it is no heading */
    private function head(Event $event, string $copy, string $title, string $made, string $locale, ?string $count = null): string
    {
        $text = InstrumentSans::html(...);
        $heading = 'room' === $copy ? '<p class="title">' . $text($title) . '</p>' : '<h1>' . $text($title) . '</h1>';

        return '<header class="head ' . $copy . '"><div>' . $heading . '<p>' . $text($this->headLine($event, $locale)) . '</p></div><p class="as-of">' . $text($made) . (null === $count ? '' : '<strong>' . $text($count) . '</strong>') . '</p></header>';
    }

    /** Repeated in every page's bottom margin: in the flow, it could end up alone on a last page. */
    private function foot(PrintDocument $document, string $file, string $locale): string
    {
        $text = InstrumentSans::html(...);
        $note = PrintDocument::TableLists === $document ? '<p>' . $text($this->word('chairs_numbered', $locale)) . '</p>' : '';

        return '<footer class="running-foot">' . $note . '<div class="foot"><span class="file">' . $text($file) . '</span><span class="number"></span></div></footer>';
    }

    private function emptyPage(string $key, string $locale): string
    {
        return '<p class="empty-page">' . InstrumentSans::html($this->word($key, $locale)) . '</p>';
    }

    /** @param list<Place> $places a block per table and row, then the single seats as one block */
    private function lists(array $places, string $locale): string
    {
        $blocks = Vec\map(
            Vec\filter($places, static fn (array $place): bool => 'seat' !== $place['kind']),
            fn (array $place): string => $this->block($place['name'], $place['section'], $place['taken'], $place['seats'], Str\join(Vec\map($place['chairs'], fn (array $chair): string => $this->line('chair', (string) $chair['number'], $chair, $locale)), ''), $locale),
        );
        $singles = Vec\values(Vec\filter($places, static fn (array $place): bool => 'seat' === $place['kind']));

        if ([] !== $singles) {
            $lines = Str\join(Vec\map($singles, fn (array $place): string => Str\join(Vec\map($place['chairs'], fn (array $chair): string => $this->line('seat', $place['name'], $chair, $locale)), '')), '');
            $blocks[] = $this->block($this->word('single_seats', $locale), null, Math\sum(Vec\map($singles, static fn (array $place): int => $place['taken'])), Math\sum(Vec\map($singles, static fn (array $place): int => $place['seats'])), $lines, $locale);
        }

        return '<div class="columns">' . Str\join($blocks, '') . '</div>';
    }

    private function block(string $name, ?string $section, int $taken, int $seats, string $lines, string $locale): string
    {
        $count = $this->word('taken_of', $locale, ['taken' => $taken, 'seats' => $seats]);

        return '<section class="block"><h2><span class="name">' . InstrumentSans::html($name) . '</span><span class="meta">'
            . InstrumentSans::html(null === $section ? $count : $section . ' · ' . $count)
            . '</span></h2><table><tbody>' . $lines . '</tbody></table></section>';
    }

    /** @param array{number: int, state: string, name: ?string} $chair */
    private function line(string $kind, string $heading, array $chair, string $locale): string
    {
        $text = InstrumentSans::html($chair['name'] ?? $this->word($chair['state'], $locale));

        return 'taken' === $chair['state']
            ? '<tr><th class="' . $kind . '" scope="row">' . InstrumentSans::html($heading) . '</th><td>' . $text . '</td></tr>'
            : '<tr class="quiet"><th class="' . $kind . '" scope="row">' . InstrumentSans::html($heading) . '</th><td><span>' . $text . '</span></td></tr>';
    }

    /** @param list<Place> $tables */
    private function cards(array $tables, string $foot, Paper $paper, string $locale): string
    {
        $pages = Iter\count($tables);
        $room = self::cardNameRoom($paper, $foot, $this->word('page', $locale, ['n' => $pages, 'm' => $pages]));

        return Str\join(Vec\map_with_key($tables, fn (int $index, array $table): string => $this->card($table['name'], self::cardNamePt($table['name'], $paper, $room), $foot, $this->word('page', $locale, ['n' => $index + 1, 'm' => $pages]), $locale)), '');
    }

    private function card(string $table, int $size, string $foot, string $page, string $locale): string
    {
        $class = self::CARD_NAME_PT[$size] ?? '';
        $name = '<h1' . ('' === $class ? '' : ' class="' . $class . '"') . '>' . InstrumentSans::html($table) . '</h1>';

        return '<section class="card"><div class="face top">' . $name . '</div><div class="fold"><span class="fold-word">' . InstrumentSans::html($this->word('fold', $locale)) . '</span></div><div class="face bottom">' . $name . '</div><p class="made" style="padding-right: ' . self::pt(InstrumentSans::regular($page, 12) + self::GAP_PT) . '"><span class="file">' . InstrumentSans::html($foot) . '</span><span class="number">' . InstrumentSans::html($page) . '</span></p></section>';
    }

    private function headLine(Event $event, string $locale): string
    {
        $venue = Str\join(Vec\filter_nulls([$event->getVenueName(), $event->getVenueCity()]), ', ');

        return Str\join(Vec\filter([$event->getName(), $this->day($event->getStartsAt(), $event->getTimeZone(), $locale), $venue], static fn (string $part): bool => '' !== $part), ' · ');
    }

    /** @param array<string, int|string> $parameters */
    private function word(string $key, string $locale, array $parameters = []): string
    {
        return $this->translator->trans('seating_print.' . $key, $parameters, 'messages', $locale);
    }

    private function day(DateTimeImmutable $at, string $zone, string $locale): string
    {
        $dates = SupportedLocales::dates($locale);
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::FULL, IntlDateFormatter::NONE, new DateTimeZone($zone), null, new IntlDatePatternGenerator($dates)->getBestPattern('EEEEMMMdy') ?: null);

        return $formatter?->format($at) ?: $at->setTimezone(new DateTimeZone($zone))->format('l j F Y');
    }

    /** The date in the reader's locale and the time on the 24-hour clock, in the event's time zone. */
    private function asOf(string $zone, string $locale): string
    {
        return self::dayAndTime(DateTimeImmutable::createFromInterface($this->clock->now()), new DateTimeZone($zone), $locale);
    }

    /**
     * sc-144352: each language's head and foot with the as-of line at its longest, which a Floor plan in parts reserves, so it is cut the same in every language and on every day.
     *
     * @return array<string, Masthead>
     */
    private function widest(Event $event, PrintDocument $document, string $extension): array
    {
        return Dict\from_keys(SupportedLocales::ALL, fn (string $language): Masthead => new Masthead(
            $this->word($document->value, $language),
            $this->headLine($event, $language),
            $this->word('as_of', $language, ['at' => self::longestAsOf($language)]),
            $this->fileName($event, $document, $language, $extension),
        ));
    }

    /** The widest date and time a language's as-of line can show: 28 years from 2028 give every date on every weekday, and neither depends on the event. */
    private static function longestAsOf(string $language): string
    {
        static $longest = [];

        return $longest[$language] ??= (static function () use ($language): string {
            $days = Dict\from_entries(Vec\map(Vec\range(0, 28 * 365 + 6), static function (int $n): array {
                $day = new DateTimeImmutable('2028-01-01 00:00:00 UTC')->modify('+' . $n . ' days');

                return [$day->format('N-m-d'), $day];
            }));
            $times = Vec\map(Vec\range(0, 24 * 60 - 1), static fn (int $minute): string => Str\format('%02d:%02d', Math\div($minute, 60), $minute % 60));

            return self::widestOf(Vec\map(Vec\values($days), self::asOfDay(new DateTimeZone('UTC'), $language))) . ', ' . self::widestOf($times);
        })();
    }

    /** @param list<string> $texts */
    private static function widestOf(array $texts): string
    {
        $widths = Dict\from_keys(Vec\unique($texts), static fn (string $text): float => InstrumentSans::medium($text, 12));

        return Iter\reduce_with_keys($widths, static fn (string $wide, string $text, float $width): string => $width > $widths[$wide] ? $text : $wide, Iter\first_key($widths) ?? '');
    }

    private static function dayAndTime(DateTimeImmutable $at, DateTimeZone $zone, string $locale): string
    {
        $time = IntlDateFormatter::create(SupportedLocales::dates($locale), IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, 'HH:mm');

        return self::asOfDay($zone, $locale)($at) . ', ' . ($time?->format($at) ?: $at->setTimezone($zone)->format('H:i'));
    }

    /** @return Closure(DateTimeImmutable): string the as-of line's date: the weekday, the day and the month in full */
    private static function asOfDay(DateTimeZone $zone, string $locale): Closure
    {
        $dates = SupportedLocales::dates($locale);
        $day = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, new IntlDatePatternGenerator($dates)->getBestPattern('EEEEMMMMd') ?: 'EEEE d MMMM');

        return static fn (DateTimeImmutable $at): string => $day?->format($at) ?: $at->setTimezone($zone)->format('l j F');
    }

    /** The height each half of the paper leaves a card's name, centred in it, as the design measures it rather than the card a millimetre shorter: clear of the made line, in as many 12 pt lines as it takes beside "Page n of m", at the foot of the bottom half, and so by as much at the fold, which also clears **Fold**. */
    private static function cardNameRoom(Paper $paper, string $foot, string $page): float
    {
        $width = static fn (string $run): float => InstrumentSans::regular($run, 12);
        $lines = LineBreaks::count($foot, self::across($paper) - $width($page) - self::GAP_PT, $width);
        $end = Math\maxva(self::CARD_FOLD_WORD_PT, self::CARD_MADE_BOTTOM_PT + self::FOOT_LINE_PT * $lines);

        return $paper->millimetres()[1] / self::PT_MM / 2 - 2 * $end;
    }

    /** The first of the name's sizes at which its letters, from the top of the first line to the foot of the last, fit the room. */
    private static function cardNamePt(string $name, Paper $paper, float $room): int
    {
        $across = $paper->millimetres()[0] / self::PT_MM - 2 * self::CARD_SIDE_PT;
        $line = LineBreaks::eastAsian($name) ? self::CARD_EAST_ASIAN_LINE_EM : self::CARD_LINE_EM;
        $sizes = Vec\keys(self::CARD_NAME_PT);
        $sizes = Str\length($name) > 14 ? Vec\drop($sizes, 1) : $sizes;

        foreach ($sizes as $size) {
            $lines = LineBreaks::count($name, $across, static fn (string $run): float => InstrumentSans::width($run, $size) * PlanKey::BOLD);

            if ((($lines - 1) * $line + 1) * $size <= $room) {
                return $size;
            }
        }

        return Iter\last_key(self::CARD_NAME_PT);
    }

    private static function across(Paper $paper): float
    {
        return $paper->millimetres()[0] / self::PT_MM - self::SIDES_PT;
    }

    private static function pt(float $points): string
    {
        return Str\format_number($points, 2, '.', '') . 'pt';
    }

    private static function cssString(string $words): string
    {
        $quoted = '"' . Str\replace_every($words, ['\\' => '\\\\', '"' => '\\"']) . '"';

        return Str\replace_every($quoted, ["\u{1}" => '" counter(page) "', "\u{2}" => '" counter(pages) "']);
    }

    private static function e(string $text): string
    {
        return Html\encode_special_characters($text);
    }
}
