<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use BcMath\Number;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/**
 * What a From the menu line costs (sc-163895), as counts and never as names: each course's table, and the guests costed at a course's average or left out, each counted once however many courses it applies to. `answered` of `room` are See picks' header (sc-3909).
 *
 * @phpstan-type AtAverage array{notChosen: int, needsHost: int, menuChanged: int, notNamed: int}
 */
final readonly class MenuCost
{
    /**
     * @param list<MenuCourseCost> $courses
     * @param AtAverage            $atAverage
     */
    public function __construct(
        public array $courses,
        public array $atAverage,
        public int $waiting,
        public int $answered,
        public int $room,
    ) {
    }

    public static function none(int $waiting = 0): self
    {
        return new self([], ['notChosen' => 0, 'needsHost' => 0, 'menuChanged' => 0, 'notNamed' => 0], $waiting, 0, 0);
    }

    public function hasMenu(): bool
    {
        return [] !== $this->courses;
    }

    public function confirmedMinor(): Number
    {
        return new Number(Iter\reduce($this->courses, static fn (int $sum, MenuCourseCost $course): int => $sum + $course->subtotalMinor(), 0));
    }

    /** sc-84's extra heads, those who may yet come, at each course's average, course by course; a course with no average adds nothing for them. */
    public function potentialMinor(int $extraHeads): Number
    {
        $extra = Iter\reduce($this->courses, static fn (int $sum, MenuCourseCost $course): int => $sum + ($course->atAverage(Math\maxva(0, $extraHeads)) ?? 0), 0);

        return $this->confirmedMinor()->add($extra);
    }

    /** A what-if that adds guests prices them at every course's average, so it knows what it adds only when each has one (sc-86). */
    public function everyAveragePriced(): bool
    {
        return Iter\all($this->courses, static fn (MenuCourseCost $course): bool => $course->averagePriced());
    }

    /** @return list<MenuCourseCost> the courses that cost none of the guests at their average, each with how many it leaves out */
    public function coursesLeftOut(): array
    {
        return Vec\filter($this->courses, static fn (MenuCourseCost $course): bool => !$course->averagePriced() && $course->atAverageGuests() > 0);
    }
}
