<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Entity\Event;
use App\Entity\SeatAssignment;
use App\Enum\Paper;
use App\Locale\SupportedLocales;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingTableRepository;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Html;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Table lists and Table cards as HTML for the PDF (sc-4024): only tables, rows, seats and guests' names are read, so nothing private can reach a page. */
final readonly class SeatingPaper
{
    private const string STYLE = <<<'CSS'
        @page { size: %s; margin: 16mm 16mm 20mm; @bottom-right { content: %s; font-size: 8pt; } }
        html { font-size: 10pt; color: #000; background: #fff; }
        body { margin: 0; }
        h1 { font-size: 18pt; margin: 0 0 4pt; }
        .head p, .foot { margin: 0 0 2pt; font-size: 9pt; }
        .block { border: 1px solid #000; margin: 10pt 0 0; padding: 6pt 8pt; break-inside: avoid; }
        .block h2 { font-size: 12pt; margin: 0 0 2pt; }
        .block p { margin: 0 0 4pt; font-size: 9pt; }
        table { width: 100%%; border-collapse: collapse; }
        th, td { padding: 2pt 4pt; text-align: left; border-top: 1px solid #000; }
        th.chair { width: 12%%; font-weight: 400; }
        .quiet td { font-style: italic; color: #333; }
        @page card { margin: 0; @bottom-right { content: none; } }
        .card { page: card; page-break-after: always; height: %s; position: relative; overflow: hidden; }
        .card:last-of-type { page-break-after: auto; }
        .face { position: absolute; left: 0; right: 0; height: 50%%; box-sizing: border-box; padding: 0 10mm; text-align: center; display: flex; align-items: center; justify-content: center; }
        .face h1 { font-size: 99pt; margin: 0; overflow-wrap: anywhere; line-height: 1.1; }
        .face h1.long { font-size: 72pt; }
        .face.top { top: 0; transform: rotate(180deg); }
        .face.bottom { bottom: 0; }
        .fold { position: absolute; left: 0; right: 0; top: 50%%; border-top: 1px dashed #000; }
        .made { position: absolute; left: 0; right: 0; bottom: 0; font-size: 12px; text-align: center; }
        CSS;

    public function __construct(
        private SeatingPlanRepository $planRepository,
        private SeatingTableRepository $tableRepository,
        private SeatingRowRepository $rowRepository,
        private SeatingSeatRepository $seatRepository,
        private SeatAssignmentRepository $assignmentRepository,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private FloorPlanPaper $floorPlan,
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

    public function html(Event $event, PrintDocument $document, Paper $paper, string $locale, string $extension = 'pdf'): string
    {
        if (PrintDocument::FloorPlan === $document) {
            return $this->floorPlan->html($event, $paper, $locale, $this->word($document->value, $locale), $this->day($event->getStartsAt(), $event->getTimeZone(), $locale, 'EEEEMMMdy'), $this->word('as_of', $locale, ['at' => $this->asOf($event->getTimeZone(), $locale)]), $this->fileName($event, $document, $locale, $extension));
        }

        $places = $this->places($event, $locale);
        $title = $this->word($document->value, $locale);
        $made = $this->word('as_of', $locale, ['at' => $this->asOf($event->getTimeZone(), $locale)]);
        $body = PrintDocument::TableCards === $document
            ? Str\join(Vec\map($places, fn (array $place): string => $this->card($place, $made)), '')
            : $this->lists($event, $places, $title, $made, $locale);

        return Str\format(
            '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s</body></html>',
            self::e($locale),
            self::e($title . ' · ' . $event->getName()),
            Str\format(self::STYLE, $paper->pageSize(), self::cssString($this->word('page', $locale, ['n' => "\u{1}", 'm' => "\u{2}"])), $paper->cardHeight()),
            $body,
        );
    }

    /** @return list<array{name: string, section: ?string, seats: int, taken: int, chairs: list<array{number: int, state: string, name: ?string}>}> every table, row and single seat in natural name order */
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
            $places[] = $this->place($table->getName(), $table->getSection()?->getName(), $table->getSeats(), $table->getUnusableSeats(), $seated[$table->getId()->toRfc4122()] ?? []);
        }
        foreach ($this->rowRepository->findInPlan($plan) as $row) {
            $places[] = $this->place($row->getLabel(), $row->getSection()?->getName(), $row->getSeats(), $row->getUnusableSeats(), $seated[$row->getId()->toRfc4122()] ?? []);
        }
        foreach ($this->seatRepository->findInPlan($plan) as $seat) {
            $places[] = $this->place($seat->getName(), $seat->getSection()?->getName(), 1, $seat->isUnusable() ? [1] : [], $seated[$seat->getId()->toRfc4122()] ?? []);
        }

        return Vec\sort($places, static fn (array $a, array $b): int => \strnatcasecmp($a['name'], $b['name']));
    }

    /**
     * @param list<int>          $unusable
     * @param array<int, string> $names    guest by chair number
     *
     * @return array{name: string, section: ?string, seats: int, taken: int, chairs: list<array{number: int, state: string, name: ?string}>}
     */
    private function place(string $name, ?string $section, int $seats, array $unusable, array $names): array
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

        return ['name' => $name, 'section' => $section, 'seats' => $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats)), 'taken' => Iter\count($names), 'chairs' => $chairs];
    }

    private function guestName(SeatAssignment $assignment, string $locale): string
    {
        $guest = $assignment->getGuest();

        return $guest->getFullName() ?? $this->translator->trans('seating.companion_of', ['name' => $guest->getHost()?->getFullName() ?? ''], 'messages', $locale);
    }

    /** @param list<array{name: string, section: ?string, seats: int, taken: int, chairs: list<array{number: int, state: string, name: ?string}>}> $places */
    private function lists(Event $event, array $places, string $title, string $made, string $locale): string
    {
        $head = '<header class="head"><h1>' . self::e($title) . '</h1><p>' . self::e($event->getName()) . '</p><p>' . self::e($this->day($event->getStartsAt(), $event->getTimeZone(), $locale)) . '</p><p>' . self::e($made) . '</p></header>';

        if (0 === Iter\count(Vec\filter($places, static fn (array $place): bool => $place['taken'] > 0))) {
            return $head . '<p>' . self::e($this->word('nobody', $locale)) . '</p>';
        }

        return $head
            . Str\join(Vec\map($places, fn (array $place): string => $this->block($place, $locale)), '')
            . '<p class="foot">' . self::e($this->word('chairs_numbered', $locale)) . '</p>';
    }

    /** @param array{name: string, section: ?string, seats: int, taken: int, chairs: list<array{number: int, state: string, name: ?string}>} $place */
    private function block(array $place, string $locale): string
    {
        $count = $this->word('taken_of', $locale, ['taken' => $place['taken'], 'seats' => $place['seats']]);
        $rows = Str\join(Vec\map($place['chairs'], fn (array $chair): string => '<tr' . ('taken' === $chair['state'] ? '' : ' class="quiet"') . '><th class="chair" scope="row">' . $chair['number'] . '</th><td>' . self::e($chair['name'] ?? $this->word($chair['state'], $locale)) . '</td></tr>'), '');

        return '<section class="block"><h2>' . self::e($place['name']) . '</h2><p>'
            . self::e(null === $place['section'] ? $count : $place['section'] . ' · ' . $count)
            . '</p><table><tbody>' . $rows . '</tbody></table></section>';
    }

    /** @param array{name: string, ...} $place */
    private function card(array $place, string $made): string
    {
        $name = '<h1' . (Str\length($place['name']) > 14 ? ' class="long"' : '') . '>' . self::e($place['name']) . '</h1>';

        return '<section class="card"><div class="face top">' . $name . '</div><div class="fold"></div><div class="face bottom">' . $name . '</div><p class="made">' . self::e($made) . '</p></section>';
    }

    /** @param array<string, int|string> $parameters */
    private function word(string $key, string $locale, array $parameters = []): string
    {
        return $this->translator->trans('seating_print.' . $key, $parameters, 'messages', $locale);
    }

    private function day(DateTimeImmutable $at, string $zone, string $locale, ?string $skeleton = null): string
    {
        $dates = SupportedLocales::dates($locale);
        $pattern = null === $skeleton ? null : (new IntlDatePatternGenerator($dates)->getBestPattern($skeleton) ?: null);
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::FULL, IntlDateFormatter::NONE, new DateTimeZone($zone), null, $pattern);

        return $formatter?->format($at) ?: $at->setTimezone(new DateTimeZone($zone))->format('l j F Y');
    }

    /** The date in the reader's locale and the time on the 24-hour clock, in the event's time zone. */
    private function asOf(string $zone, string $locale): string
    {
        $dates = SupportedLocales::dates($locale);
        $now = DateTimeImmutable::createFromInterface($this->clock->now());
        $timeZone = new DateTimeZone($zone);
        $day = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $timeZone, null, new IntlDatePatternGenerator($dates)->getBestPattern('EEEEMMMMd') ?: 'EEEE d MMMM');
        $time = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $timeZone, null, 'HH:mm');

        return ($day?->format($now) ?: $now->setTimezone($timeZone)->format('l j F')) . ', ' . ($time?->format($now) ?: $now->setTimezone($timeZone)->format('H:i'));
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
