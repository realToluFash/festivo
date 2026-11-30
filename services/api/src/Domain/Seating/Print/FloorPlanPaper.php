<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Entity\Event;
use App\Enum\Paper;
use App\Enum\TableShape;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingTableRepository;
use Psl\Html;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class FloorPlanPaper
{
    private const int CHAIR_CM = 44;

    private const int CHAIR_GAP_CM = 8;

    private const float MARGIN_MM = 12.0;

    private const float HEAD_MM = 24.0;

    private const float LEGEND_MM = 14.0;

    private const string STYLE = <<<'CSS'
        @page { size: %s; margin: 12mm; @bottom-right { content: none; } }
        html { font-family: 'Instrument Sans', sans-serif; font-size: 9pt; color: #000; background: #fff; }
        body { margin: 0; }
        h1 { font-size: 16pt; margin: 0 0 2pt; }
        .head p, .legend p { margin: 0 0 1pt; font-size: 9pt; }
        .room { position: relative; border: 0.4mm solid #000; box-sizing: content-box; }
        .item { position: absolute; box-sizing: border-box; }
        .table { border: 0.35mm solid #000; background: #fff; }
        .table.round { border-radius: 50%%; }
        .chair { position: absolute; box-sizing: border-box; border-radius: 50%%; border: 0.3mm solid #000; background: #fff; text-align: center; line-height: 1; overflow: hidden; }
        .chair.taken, .key.taken { background: #000; }
        .chair.unusable, .key.unusable { border-style: dashed; }
        .label { position: absolute; text-align: center; line-height: 1.15; font-size: 6pt; white-space: nowrap; }
        .label b { font-size: 7pt; }
        .legend { margin-top: 3mm; }
        .legend ul { list-style: none; margin: 0; padding: 0; }
        .legend li { display: inline-block; margin-right: 6mm; }
        .key { display: inline-block; width: 3.2mm; height: 3.2mm; border-radius: 50%%; border: 0.3mm solid #000; background: #fff; vertical-align: middle; margin-right: 1.5mm; box-sizing: border-box; }
        CSS;

    public function __construct(
        private SeatingPlanRepository $planRepository,
        private SeatingTableRepository $tableRepository,
        private SeatingRowRepository $rowRepository,
        private SeatingSeatRepository $seatRepository,
        private SeatAssignmentRepository $assignmentRepository,
        private TranslatorInterface $translator,
    ) {
    }

    public function html(Event $event, Paper $paper, string $locale, string $title, string $made): string
    {
        $plan = $this->planRepository->findOneForEvent($event);

        if (null === $plan) {
            return '';
        }

        $taken = [];
        foreach ($this->assignmentRepository->findInPlan($plan) as $assignment) {
            $taken[$assignment->getPlaceId()->toRfc4122()][$assignment->getSeat()] = true;
        }

        $items = [];
        foreach ($this->tableRepository->findInPlan($plan) as $table) {
            $items[] = $this->table($table->getName(), $table->getSection()?->getName(), $table->getShape(), $table->getSeats(), $table->getEndSeats(), $table->getWidthCm(), $table->getLengthCm(), $table->getRotation(), $table->getXCm(), $table->getYCm(), $table->getUnusableSeats(), $taken[$table->getId()->toRfc4122()] ?? [], $locale);
        }
        foreach ($this->rowRepository->findInPlan($plan) as $row) {
            $items[] = $this->row($row->getLabel(), $row->getSection()?->getName(), $row->getSeats(), $row->getSpacingCm(), $row->getRotation(), $row->getXCm(), $row->getYCm(), $row->getUnusableSeats(), $taken[$row->getId()->toRfc4122()] ?? [], $locale);
        }
        foreach ($this->seatRepository->findInPlan($plan) as $seat) {
            $items[] = $this->single($seat->getName(), $seat->getSection()?->getName(), $seat->getXCm(), $seat->getYCm(), $seat->isUnusable(), isset($taken[$seat->getId()->toRfc4122()][1]));
        }

        $landscape = $plan->getWidthCm() >= $plan->getLengthCm();
        [$sheetW, $sheetH] = $paper->millimetres();
        [$sheetW, $sheetH] = $landscape ? [$sheetH, $sheetW] : [$sheetW, $sheetH];
        $boxW = $sheetW - 2 * self::MARGIN_MM - 0.8;
        $boxH = $sheetH - 2 * self::MARGIN_MM - self::HEAD_MM - self::LEGEND_MM - 0.8;
        $scale = Math\minva($boxW / Math\maxva(1, $plan->getWidthCm()), $boxH / Math\maxva(1, $plan->getLengthCm()));
        $room = self::px($plan->getWidthCm() * $scale, $plan->getLengthCm() * $scale);

        $drawn = Str\join(Vec\map($items, static fn (callable $item): string => (string) $item($scale)), '');
        $name = $plan->getRoomName();
        $head = '<header class="head"><h1>' . self::e($title) . '</h1><p>' . self::e($event->getName() . (null === $name || '' === $name ? '' : ' · ' . $name)) . '</p><p>' . self::e($made) . '</p></header>';
        $legend = '<footer class="legend"><ul>'
            . Str\join(Vec\map(['taken', 'empty', 'unusable'], fn (string $state): string => '<li><span class="key ' . $state . '"></span>' . self::e($this->word($state, $locale)) . '</li>'), '')
            . '</ul><p>' . self::e($this->word('floor_legend', $locale)) . '</p></footer>';

        return Str\format(
            '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s<div class="room" style="%s">%s</div>%s</body></html>',
            self::e($locale),
            self::e($title . ' · ' . $event->getName()),
            Str\format(self::STYLE, $paper->pageSize() . ($landscape ? ' landscape' : '')),
            $head,
            $room,
            $drawn,
            $legend,
        );
    }

    /**
     * @param list<int>        $unusable
     * @param array<int, true> $taken
     *
     * @return callable(float): string
     */
    private function table(string $name, ?string $section, TableShape $shape, int $seats, int $endSeats, int $widthCm, int $lengthCm, int $rotation, int $x, int $y, array $unusable, array $taken, string $locale): callable
    {
        return function (float $scale) use ($name, $section, $shape, $seats, $endSeats, $widthCm, $lengthCm, $rotation, $x, $y, $unusable, $taken, $locale): string {
            $chairs = '';
            foreach ($this->tableChairs($shape, $seats, $endSeats, $widthCm, $lengthCm) as $index => [$cx, $cy]) {
                $chairs .= $this->chair($cx, $cy, $this->state($index + 1, $unusable, $taken), $scale, $widthCm / 2, $lengthCm / 2);
            }
            $count = Iter\count(Vec\filter(Vec\range(1, $seats), static fn (int $n): bool => isset($taken[$n]) && !Iter\contains($unusable, $n)));
            $usable = $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats));
            $box = self::box($x - $widthCm / 2, $y - $lengthCm / 2, $widthCm, $lengthCm, $scale);

            return '<div class="item table ' . ($shape->isRound() ? 'round' : 'long') . '" style="' . $box . ($rotation > 0 ? ' transform: rotate(' . $rotation . 'deg);' : '') . '">' . $chairs . '</div>'
                . $this->label($x, $y, $scale, $name, $section, $this->word('taken_of', $locale, ['taken' => $count, 'seats' => $usable]));
        };
    }

    /**
     * @param list<int>        $unusable
     * @param array<int, true> $taken
     *
     * @return callable(float): string
     */
    private function row(string $label, ?string $section, int $seats, int $spacingCm, int $rotation, int $x, int $y, array $unusable, array $taken, string $locale): callable
    {
        return function (float $scale) use ($label, $section, $seats, $spacingCm, $rotation, $x, $y, $unusable, $taken, $locale): string {
            $length = $spacingCm * $seats;
            $chairs = '';
            for ($n = 1; $n <= $seats; ++$n) {
                $chairs .= $this->chair(($n - 0.5) * $spacingCm - $length / 2, 0.0, $this->state($n, $unusable, $taken), $scale, $length / 2, self::CHAIR_CM / 2);
            }
            $count = Iter\count(Vec\filter(Vec\range(1, $seats), static fn (int $n): bool => isset($taken[$n]) && !Iter\contains($unusable, $n)));
            $usable = $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats));
            $box = self::box($x - $length / 2, $y - self::CHAIR_CM / 2, $length, self::CHAIR_CM, $scale);

            return '<div class="item" style="' . $box . ($rotation > 0 ? ' transform: rotate(' . $rotation . 'deg);' : '') . '">' . $chairs . '</div>'
                . $this->label($x, $y - self::CHAIR_CM, $scale, $label, $section, $this->word('taken_of', $locale, ['taken' => $count, 'seats' => $usable]));
        };
    }

    /** @return callable(float): string */
    private function single(string $name, ?string $section, int $x, int $y, bool $unusable, bool $taken): callable
    {
        return fn (float $scale): string => '<div class="item" style="' . self::box($x - self::CHAIR_CM / 2, $y - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale) . '">' . $this->chair(0.0, 0.0, match (true) {
            $unusable => 'unusable',
            $taken => 'taken',
            default => 'empty',
        }, $scale, self::CHAIR_CM / 2, self::CHAIR_CM / 2) . '</div>'
            . $this->label($x, $y + self::CHAIR_CM / 2 + 6, $scale, $name, $section, null);
    }

    /** @return list<array{float, float}> each chair's centre from the table's centre, in cm */
    private function tableChairs(TableShape $shape, int $seats, int $endSeats, int $widthCm, int $lengthCm): array
    {
        $chairs = [];

        if ($shape->isRound()) {
            $radius = $widthCm / 2 + self::CHAIR_GAP_CM + self::CHAIR_CM / 2;
            for ($i = 0; $i < $seats; ++$i) {
                $angle = 2 * \M_PI * $i / Math\maxva(1, $seats);
                $chairs[] = [$radius * Math\sin($angle), -$radius * Math\cos($angle)];
            }

            return $chairs;
        }

        $offset = self::CHAIR_GAP_CM + self::CHAIR_CM / 2;
        $right = Math\div($endSeats, 2);
        $left = $endSeats - $right;
        $sides = $seats - $endSeats;
        $top = Math\div($sides + 1, 2);
        $bottom = $sides - $top;
        for ($i = 0; $i < $top; ++$i) {
            $chairs[] = [-$widthCm / 2 + $widthCm * ($i + 0.5) / $top, -$lengthCm / 2 - $offset];
        }
        for ($i = 0; $i < $right; ++$i) {
            $chairs[] = [$widthCm / 2 + $offset, -$lengthCm / 2 + $lengthCm * ($i + 0.5) / $right];
        }
        for ($i = 0; $i < $bottom; ++$i) {
            $chairs[] = [$widthCm / 2 - $widthCm * ($i + 0.5) / $bottom, $lengthCm / 2 + $offset];
        }
        for ($i = 0; $i < $left; ++$i) {
            $chairs[] = [-$widthCm / 2 - $offset, $lengthCm / 2 - $lengthCm * ($i + 0.5) / $left];
        }

        return $chairs;
    }

    /**
     * @param list<int>        $unusable
     * @param array<int, true> $taken
     */
    private function state(int $number, array $unusable, array $taken): string
    {
        return match (true) {
            Iter\contains($unusable, $number) => 'unusable',
            isset($taken[$number]) => 'taken',
            default => 'empty',
        };
    }

    private function chair(float $cx, float $cy, string $state, float $scale, float $halfW, float $halfH): string
    {
        $box = self::box($halfW + $cx - self::CHAIR_CM / 2, $halfH + $cy - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale);

        return '<span class="chair ' . $state . '" style="' . $box . '"></span>';
    }

    private function label(float $x, float $y, float $scale, string $name, ?string $section, ?string $count): string
    {
        $lines = '<b>' . self::e($name) . '</b>' . (null === $section ? '' : '<br>' . self::e($section)) . (null === $count ? '' : '<br>' . self::e($count));
        $width = 220;

        return '<div class="label" style="' . self::box($x - $width / 2, $y - 14, $width, 28, $scale) . '">' . $lines . '</div>';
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

    private static function px(float $widthMm, float $heightMm): string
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
