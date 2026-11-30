<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\FloorGeometry;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Enum\Paper;
use App\Enum\TableShape;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\SeatingTableRepository;
use Psl\Html;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class FloorPlanPaper
{
    private const int CHAIR_CM = 44;

    private const int ROW_GAP_CM = 22;

    private const float WALL_MM = 0.4;

    private const float PT_MM = 25.4 / 72;

    /** The demo's FloorSheet, in points from the paper's edges: its sides, head and foot, then the room's top and what stays free under it; the foot's 20 is the page's own margin. */
    private const int SIDE_PT = 36;

    private const int HEAD_PT = 30;

    private const int ROOM_TOP_PT = 92;

    private const int UNDER_ROOM_PT = 108;

    private const float HEAD_LINE_PT = 16.8;

    private const float LEGEND_LINE_PT = 12.0;

    private const int LEGEND_LINES_HELD = 2;

    private const float LABEL_GAP_MM = 1.6;

    private const int SCALE_CM = 500;

    private const string EAST_ASIAN = '[\p{Han}\p{Hiragana}\p{Katakana}\p{Hangul}]';

    private const string BREAKS = '/(?<=[\s-])|(?<=' . self::EAST_ASIAN . ')|(?=' . self::EAST_ASIAN . ')/u';

    /** @var list<string> a section's outline, in millimetres of dash and gap, by the order the sections were added; the plan's own outline has none */
    private const array DASHES = ['', '1.8 1', '0.5 0.8', '3 0.8 0.5 0.8'];

    private const string CROSS = '<svg class="cross" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>%s</title><path d="M2.5 2.5L7.5 7.5M7.5 2.5L2.5 7.5" stroke="#000" stroke-width="1.4" fill="none"/></svg>';

    private const string STYLE = <<<'CSS'
        @page { size: %s; margin: 30pt 36pt 20pt; @bottom-right { content: none; } }
        html { font-family: 'Instrument Sans', 'Noto Sans', 'Noto Sans Arabic', 'Noto Sans CJK SC', 'Noto Sans CJK JP', 'Noto Sans CJK KR', sans-serif; font-size: 9pt; color: #000; background: #fff; }
        body { margin: 0; }
        .head { display: flex; align-items: flex-end; gap: 12pt; padding-bottom: 10pt; margin-bottom: 8pt; border-bottom: 1.5pt solid #000; }
        .head div { flex: 1; min-width: 0; }
        h1 { font-size: 20pt; font-weight: 700; line-height: 1.2; letter-spacing: -0.01em; margin: 0; }
        .head p { margin: 0; font-size: 12pt; font-weight: 500; line-height: 1.4; color: #333; }
        .head .as-of { white-space: nowrap; }
        .room { position: absolute; border: 0.4mm solid #000; box-sizing: content-box; }
        .item { position: absolute; box-sizing: border-box; }
        .outline { position: absolute; left: -0.35mm; top: -0.35mm; }
        .chair { position: absolute; box-sizing: border-box; border-radius: 50%%; border: 0.3mm solid #000; background: #fff; text-align: center; line-height: 1; overflow: hidden; }
        .chair.taken, .key.taken { background: #000; }
        .chair.held, .key.held { background: linear-gradient(90deg, #000 50%%, #fff 50%%); }
        .cross { display: block; width: 100%%; height: 100%%; }
        .legend .dash { display: inline-block; width: 8mm; height: 2mm; vertical-align: middle; margin-right: 1.5mm; }
        .scale { position: absolute; margin: 0; font-size: 8pt; line-height: 5pt; white-space: nowrap; }
        .scale i { display: inline-block; height: 5pt; background: #000; vertical-align: top; margin-right: 6pt; }
        .foot { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: space-between; gap: 12pt; font-size: 8pt; color: #333; }
        .foot span + span { white-space: nowrap; }
        .label.beside { text-align: left; }
        .label { position: absolute; text-align: center; line-height: 1.15; font-size: 6pt; white-space: nowrap; }
        .label b { font-size: 7pt; }
        .legend { position: absolute; left: 0; right: 0; bottom: 24pt; line-height: 12pt; }
        .legend .sections { margin-top: 4pt; }
        .legend ul { list-style: none; margin: 0; padding: 0; }
        .legend li { display: inline-block; margin-right: 6mm; }
        .key { display: inline-block; width: 3.2mm; height: 3.2mm; border-radius: 50%%; border: 0.3mm solid #000; background: #fff; vertical-align: middle; margin-right: 1.5mm; box-sizing: border-box; }
        CSS;

    public function __construct(
        private SeatingPlanRepository $planRepository,
        private SeatingTableRepository $tableRepository,
        private SeatingRowRepository $rowRepository,
        private SeatingSeatRepository $seatRepository,
        private SeatingSectionRepository $sectionRepository,
        private SeatAssignmentRepository $assignmentRepository,
        private TranslatorInterface $translator,
    ) {
    }

    public function html(Event $event, Paper $paper, string $locale, string $title, string $line, string $made, string $file): string
    {
        $plan = $this->planRepository->findOneForEvent($event);

        if (null === $plan) {
            return '';
        }

        $sections = [];
        foreach ($this->sectionRepository->findInPlan($plan) as $index => $section) {
            $sections[$section->getId()->toRfc4122()] = ['name' => $section->getName(), 'dash' => self::DASHES[1 + $index % (Iter\count(self::DASHES) - 1)]];
        }

        $taken = [];
        foreach ($this->assignmentRepository->findInPlan($plan) as $assignment) {
            $taken[$assignment->getPlaceId()->toRfc4122()][$assignment->getSeat()] = null === $assignment->getGuest()->getFullName() ? 'held' : 'taken';
        }

        $items = [];
        foreach ($this->tableRepository->findInPlan($plan) as $table) {
            $items[] = $this->table($table->getName(), $table->getSection()?->getName(), $table->getShape(), $table->getSeats(), $table->getEndSeats(), $table->getWidthCm(), $table->getLengthCm(), $table->getRotation(), $table->getXCm(), $table->getYCm(), $table->getUnusableSeats(), $taken[$table->getId()->toRfc4122()] ?? [], $locale, $this->dashOf($table->getSection(), $sections));
        }
        foreach ($this->rowRepository->findInPlan($plan) as $row) {
            $items[] = $this->row($row->getLabel(), $row->getSection()?->getName(), $row->getSeats(), $row->getSpacingCm(), $row->getRotation(), $row->getXCm(), $row->getYCm(), $row->getUnusableSeats(), $taken[$row->getId()->toRfc4122()] ?? [], $locale);
        }
        foreach ($this->seatRepository->findInPlan($plan) as $seat) {
            $items[] = $this->single($seat->getName(), $seat->getSection()?->getName(), $seat->getXCm(), $seat->getYCm(), $seat->isUnusable(), $taken[$seat->getId()->toRfc4122()][1] ?? null, $locale);
        }

        $landscape = $plan->getWidthCm() >= $plan->getLengthCm();
        [$sheetW, $sheetH] = $paper->millimetres();
        [$sheetW, $sheetH] = $landscape ? [$sheetH, $sheetW] : [$sheetW, $sheetH];
        $across = $sheetW - 2 * self::SIDE_PT * self::PT_MM;
        $proposed = $this->word('proposed_print', $locale);
        $beside = $across - self::width($made . '  ', 12);
        $top = self::ROOM_TOP_PT + self::HEAD_LINE_PT * (self::lines(self::pieces($line), 12, $beside) - 1);
        $legendLines = 1 + self::lines([...Vec\map($sections, static fn (array $section): string => $section['name'] . '         '), $proposed], 9, $across);
        $under = self::UNDER_ROOM_PT + self::LEGEND_LINE_PT * Math\maxva(0, $legendLines - self::LEGEND_LINES_HELD);
        $scale = Math\minva($across / Math\maxva(1, $plan->getWidthCm()), ($sheetH - ($top + $under) * self::PT_MM) / Math\maxva(1, $plan->getLengthCm()));
        $roomLeft = ($across - $plan->getWidthCm() * $scale) / 2;
        $roomTop = ($top - self::HEAD_PT) * self::PT_MM;
        $room = 'left: ' . self::mm($roomLeft - self::WALL_MM) . 'mm; top: ' . self::mm($roomTop - self::WALL_MM) . 'mm; ' . self::size($plan->getWidthCm() * $scale, $plan->getLengthCm() * $scale);
        $bar = '<p class="scale" style="left: ' . self::mm($roomLeft) . 'mm; top: ' . self::mm($roomTop + $plan->getLengthCm() * $scale + 14 * self::PT_MM) . 'mm;"><i style="width: ' . self::mm(self::SCALE_CM * $scale) . 'mm"></i>' . self::e($this->word('scale', $locale)) . '</p>';

        $drawn = Str\join(Vec\map($items, static fn (callable $item): string => (string) $item($scale)), '');
        $head = '<header class="head"><div><h1>' . self::e($title) . '</h1><p>' . self::e($line) . '</p></div><p class="as-of">' . self::e($made) . '</p></header>';
        $key = fn (string $state): string => '<span class="key ' . $state . '">' . ('unusable' === $state ? $this->cross($locale) : '') . '</span>';
        $lines = Str\join(Vec\map(Vec\values($sections), static fn (array $section): string => '<li><svg class="dash" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 2"><title>' . self::e($section['name']) . '</title><line x1="0" y1="1" x2="8" y2="1" stroke="#000" stroke-width="0.35"' . ('' === $section['dash'] ? '' : ' stroke-dasharray="' . $section['dash'] . '"') . '/></svg>' . self::e($section['name']) . '</li>'), '');
        $legend = '<footer class="legend"><ul>'
            . Str\join(Vec\map(['taken', 'held', 'empty', 'unusable'], fn (string $state): string => '<li>' . $key($state) . self::e($this->word($state, $locale)) . '</li>'), '')
            . '</ul><ul class="sections">' . $lines . '<li>' . self::e($proposed) . '</li></ul></footer>'
            . '<div class="foot"><span>' . self::e($file) . '</span><span>' . self::e($this->word('page', $locale, ['n' => 1, 'm' => 1])) . '</span></div>';

        return Str\format(
            '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s<div class="room" style="%s">%s</div>%s%s</body></html>',
            self::e($locale),
            self::e($title . ' · ' . $event->getName()),
            Str\format(self::STYLE, $paper->pageSize() . ($landscape ? ' landscape' : '')),
            $head,
            $room,
            $drawn,
            $bar,
            $legend,
        );
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     *
     * @return callable(float): string
     */
    private function table(string $name, ?string $section, TableShape $shape, int $seats, int $endSeats, int $widthCm, int $lengthCm, int $rotation, int $x, int $y, array $unusable, array $taken, string $locale, string $dash): callable
    {
        return function (float $scale) use ($name, $section, $shape, $seats, $endSeats, $widthCm, $lengthCm, $rotation, $x, $y, $unusable, $taken, $locale, $dash): string {
            $chairs = '';
            foreach (FloorGeometry::chairs($shape, $seats, $endSeats, $widthCm, $lengthCm) as $index => [$cx, $cy]) {
                $chairs .= $this->chair($cx, $cy, $this->state($index + 1, $unusable, $taken), $scale, $widthCm / 2, $lengthCm / 2, $locale);
            }
            $count = Iter\count(Vec\filter(Vec\range(1, $seats), static fn (int $n): bool => isset($taken[$n]) && !Iter\contains($unusable, $n)));
            $usable = $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats));
            $box = self::box($x - $widthCm / 2, $y - $lengthCm / 2, $widthCm, $lengthCm, $scale);
            [$halfW, $halfL] = FloorGeometry::extent($shape, $widthCm, $lengthCm, $endSeats);
            $below = $shape->isRound() ? $halfL : $this->reach(2 * $halfW, 2 * $halfL, $rotation);

            return '<div class="item table ' . ($shape->isRound() ? 'round' : 'long') . '" style="' . $box . ($rotation > 0 ? ' transform: rotate(' . $rotation . 'deg);' : '') . '">' . $this->outline($shape, $widthCm * $scale, $lengthCm * $scale, $dash, $name) . $chairs . '</div>'
                . $this->label($x, $y + $below + self::LABEL_GAP_MM / $scale, $scale, $name . ' ' . $this->word('taken_of', $locale, ['taken' => $count, 'seats' => $usable]), $section);
        };
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     *
     * @return callable(float): string
     */
    private function row(string $label, ?string $section, int $seats, int $spacingCm, int $rotation, int $x, int $y, array $unusable, array $taken, string $locale): callable
    {
        return function (float $scale) use ($label, $section, $seats, $spacingCm, $rotation, $x, $y, $unusable, $taken, $locale): string {
            $length = $spacingCm * $seats;
            $chairs = '';
            for ($n = 1; $n <= $seats; ++$n) {
                $chairs .= $this->chair(($n - 0.5) * $spacingCm - $length / 2, 0.0, $this->state($n, $unusable, $taken), $scale, $length / 2, self::CHAIR_CM / 2, $locale);
            }
            $count = Iter\count(Vec\filter(Vec\range(1, $seats), static fn (int $n): bool => isset($taken[$n]) && !Iter\contains($unusable, $n)));
            $usable = $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats));
            $box = self::box($x - $length / 2, $y - self::CHAIR_CM / 2, $length, self::CHAIR_CM, $scale);

            return '<div class="item" style="' . $box . ($rotation > 0 ? ' transform: rotate(' . $rotation . 'deg);' : '') . '">' . $chairs . '</div>'
                . $this->label($x, $y + $this->reach($length, self::CHAIR_CM, $rotation) + self::ROW_GAP_CM, $scale, $this->word('row_name', $locale, ['label' => $label]) . ' ' . $this->word('taken_of', $locale, ['taken' => $count, 'seats' => $usable]), $section);
        };
    }

    /** @return callable(float): string */
    private function single(string $name, ?string $section, int $x, int $y, bool $unusable, ?string $taken, string $locale): callable
    {
        return fn (float $scale): string => '<div class="item" style="' . self::box($x - self::CHAIR_CM / 2, $y - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale) . '">' . $this->chair(0.0, 0.0, match (true) {
            $unusable => 'unusable',
            null !== $taken => $taken,
            default => 'empty',
        }, $scale, self::CHAIR_CM / 2, self::CHAIR_CM / 2, $locale) . '</div>'
            . $this->label($x + self::CHAIR_CM / 2 + 6, $y, $scale, $name, $section, true);
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     */
    private function state(int $number, array $unusable, array $taken): string
    {
        return match (true) {
            Iter\contains($unusable, $number) => 'unusable',
            isset($taken[$number]) => $taken[$number],
            default => 'empty',
        };
    }

    private function chair(float $cx, float $cy, string $state, float $scale, float $halfW, float $halfH, string $locale): string
    {
        $box = self::box($halfW + $cx - self::CHAIR_CM / 2, $halfH + $cy - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale);

        return '<span class="chair ' . $state . '" style="' . $box . '">' . ('unusable' === $state ? $this->cross($locale) : '') . '</span>';
    }

    private function cross(string $locale): string
    {
        return Str\format(self::CROSS, self::e($this->word('unusable', $locale)));
    }

    /** @param array<string, array{name: string, dash: string}> $sections */
    private function dashOf(?SeatingSection $section, array $sections): string
    {
        return null === $section ? '' : ($sections[$section->getId()->toRfc4122()]['dash'] ?? '');
    }

    private function outline(TableShape $shape, float $widthMm, float $heightMm, string $dash, string $name): string
    {
        $w = self::mm($widthMm);
        $h = self::mm($heightMm);
        $mark = $shape->isRound()
            ? '<ellipse cx="' . self::mm($widthMm / 2) . '" cy="' . self::mm($heightMm / 2) . '" rx="' . self::mm($widthMm / 2) . '" ry="' . self::mm($heightMm / 2) . '"'
            : '<rect x="0" y="0" width="' . $w . '" height="' . $h . '"';

        return '<svg class="outline" xmlns="http://www.w3.org/2000/svg" style="width: ' . self::mm($widthMm + 0.7) . 'mm; height: ' . self::mm($heightMm + 0.7) . 'mm;" viewBox="-0.35 -0.35 ' . self::mm($widthMm + 0.7) . ' ' . self::mm($heightMm + 0.7) . '"><title>' . self::e($name) . '</title>' . $mark . ' fill="#fff" stroke="#000" stroke-width="0.35"' . ('' === $dash ? '' : ' stroke-dasharray="' . $dash . '"') . '/></svg>';
    }

    private function label(float $x, float $y, float $scale, string $name, ?string $section, bool $beside = false): string
    {
        $lines = '<b>' . self::e($name) . '</b>' . (null === $section ? '' : '<br>' . self::e($section));
        $width = 220;

        return $beside
            ? '<div class="label beside" style="' . self::box($x, $y - 14, $width, 28, $scale) . '">' . $lines . '</div>'
            : '<div class="label" style="' . self::box($x - $width / 2, $y, $width, 28, $scale) . '">' . $lines . '</div>';
    }

    private function reach(float $widthCm, float $lengthCm, int $rotation): float
    {
        $angle = $rotation * Math\PI / 180;

        return Math\abs(Math\sin($angle)) * $widthCm / 2 + Math\abs(Math\cos($angle)) * $lengthCm / 2;
    }

    /** @param array<string, int|string> $parameters */
    private function word(string $key, string $locale, array $parameters = []): string
    {
        return $this->translator->trans('seating_print.' . $key, $parameters, 'messages', $locale);
    }

    private static function box(float $left, float $top, float $width, float $height, float $scale): string
    {
        return 'left: ' . self::mm($left * $scale) . 'mm; top: ' . self::mm($top * $scale) . 'mm; width: ' . self::mm($width * $scale) . 'mm; height: ' . self::mm($height * $scale) . 'mm;';
    }

    /** @param list<string> $items how many lines they take across a width, wrapping between them */
    private static function lines(array $items, int $points, float $acrossMm): int
    {
        $lines = 1;
        $used = 0.0;

        foreach ($items as $item) {
            $wide = self::width($item, $points);

            if ($used > 0 && $used + $wide > $acrossMm) {
                ++$lines;
                $used = 0.0;
            }

            $used += $wide;
        }

        return $lines;
    }

    /** @return list<string> the text cut wherever the renderer may end a line: after a space or a hyphen, and on either side of an East Asian letter */
    private static function pieces(string $text): array
    {
        return Str\split(Regex\replace($text, self::BREAKS, "\n"), "\n");
    }

    /** A little over Instrument Sans's average advance, in millimetres; an East Asian wide character counts twice. */
    private static function width(string $text, int $points): float
    {
        return Str\width($text) * 0.55 * $points * self::PT_MM;
    }

    private static function size(float $widthMm, float $heightMm): string
    {
        return 'width: ' . self::mm($widthMm) . 'mm; height: ' . self::mm($heightMm) . 'mm;';
    }

    private static function mm(float $value): string
    {
        return Str\format_number($value, 2);
    }

    private static function e(string $text): string
    {
        return Html\encode_special_characters($text);
    }
}
