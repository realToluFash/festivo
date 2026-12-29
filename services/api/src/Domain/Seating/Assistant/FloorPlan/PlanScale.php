<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Entity\SeatingTable;
use Psl\Math;

/** Where a place on the picture is in the room: the plan's outer walls laid on the room's own width and length, turned a quarter when the picture lies the other way. */
final readonly class PlanScale
{
    /** How much nearer the room's proportions a quarter turn must bring the plan before it is turned: a near-square room is left as it is drawn. */
    private const float TURN_GAIN = 0.2;

    private const int NEAREST_CM = 5;

    private function __construct(
        private float $left,
        private float $top,
        private float $height,
        private bool $turned,
        private float $cmAcross,
        private float $cmDown,
    ) {
    }

    /** @return ?self null when the walls enclose nothing */
    public static function of(float $left, float $top, float $right, float $bottom, int $roomWidthCm, int $roomLengthCm): ?self
    {
        $width = $right - $left;
        $height = $bottom - $top;

        if ($width < 1.0 || $height < 1.0) {
            return null;
        }

        $room = Math\log($roomWidthCm / $roomLengthCm);
        $turned = Math\abs(Math\log($height / $width) - $room) + self::TURN_GAIN < Math\abs(Math\log($width / $height) - $room);

        return $turned
            ? new self($left, $top, $height, true, $roomWidthCm / $height, $roomLengthCm / $width)
            : new self($left, $top, $height, false, $roomWidthCm / $width, $roomLengthCm / $height);
    }

    /** @return array{int, int} the centre in the room, clockwise when the plan is turned */
    public function centre(float $x, float $y): array
    {
        [$across, $down] = $this->turned
            ? [$this->height - ($y - $this->top), $x - $this->left]
            : [$x - $this->left, $y - $this->top];

        return [(int) Math\round($across * $this->cmAcross), (int) Math\round($down * $this->cmDown)];
    }

    /** @return array{widthCm: int, lengthCm: int, rotation: int} a round table's, across both ways at the table scale */
    public function diameter(float $width, float $height): array
    {
        $across = self::rounded(($width + $height) / 2 * $this->evenly());

        return ['widthCm' => $across, 'lengthCm' => $across, 'rotation' => 0];
    }

    /** @return array{widthCm: int, lengthCm: int, rotation: int} the long side first, turned in the editor's steps */
    public function tableSize(float $width, float $height, float $rotation): array
    {
        [$long, $short, $degrees] = self::sides($width, $height, $rotation);

        return [
            'widthCm' => self::rounded($long * $this->evenly()),
            'lengthCm' => self::rounded($short * $this->evenly()),
            'rotation' => $this->turned ? ($degrees + 90) % 180 : $degrees,
        ];
    }

    /** @return array{widthCm: int, lengthCm: int, rotation: int} at each wall's own scale, and level when it stands square to the walls, so its width is never held to the wrong wall */
    public function featureSize(float $width, float $height, float $rotation): array
    {
        [$long, $short, $degrees] = self::sides($width, $height, $rotation);
        $degrees = $this->turned ? ($degrees + 90) % 180 : $degrees;

        if (90 === $degrees) {
            return ['widthCm' => self::rounded($short * $this->cmAcross), 'lengthCm' => self::rounded($long * $this->cmDown), 'rotation' => 0];
        }

        [$cmLong, $cmShort] = $degrees < 45 || $degrees > 135 ? [$this->cmAcross, $this->cmDown] : [$this->cmDown, $this->cmAcross];

        return ['widthCm' => self::rounded($long * $cmLong), 'lengthCm' => self::rounded($short * $cmShort), 'rotation' => $degrees];
    }

    /** The smaller of the two scales: a table keeps its proportions whatever the room was entered as. */
    private function evenly(): float
    {
        return Math\minva($this->cmAcross, $this->cmDown);
    }

    /** @return array{float, float, int<0, 179>} the long side, the short one and how far the long one is turned; a box drawn upright and called level is a quarter turn */
    private static function sides(float $width, float $height, float $rotation): array
    {
        $steps = (int) Math\round($rotation / SeatingTable::ROTATION_STEP) * SeatingTable::ROTATION_STEP;
        $degrees = (($steps % 180) + 180) % 180;
        [$long, $short] = self::unturned($width, $height, $degrees);

        return $long < $short && 0 === $degrees ? [$short, $long, 90] : [$long, $short, $degrees];
    }

    /** @return array{float, float} the sides of a rectangle turned so many degrees inside a box; at 45 degrees every rectangle of one half-perimeter has the same box, so it is read as half as deep as it is long */
    private static function unturned(float $width, float $height, int $degrees): array
    {
        $cos = Math\abs(Math\cos($degrees * Math\PI / 180));
        $sin = Math\abs(Math\sin($degrees * Math\PI / 180));
        $spread = $cos ** 2 - $sin ** 2;

        if (Math\abs($spread) < 0.1) {
            $sum = ($width + $height) / ($cos + $sin);

            return [$sum * 2 / 3, $sum / 3];
        }

        return [Math\maxva(($width * $cos - $height * $sin) / $spread, 0.0), Math\maxva(($height * $cos - $width * $sin) / $spread, 0.0)];
    }

    private static function rounded(float $cm): int
    {
        return (int) Math\round($cm / self::NEAREST_CM) * self::NEAREST_CM;
    }
}
