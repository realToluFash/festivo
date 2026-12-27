<?php

declare(strict_types=1);

namespace App\Domain\Menu\Pick;

use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Domain\Messaging\Interfaces\MealsNotChosenInterface;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MealAnswer;
use App\Repository\MealAnswerRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** The people coming with a course that asks still unanswered (sc-80901): any answer, chef's choice and skipped included, settles a course. */
final readonly class MealsNotChosen implements MealsNotChosenInterface
{
    public function __construct(
        private GuestMenu $guestMenu,
        private HeadcountCalculator $headcountCalculator,
        private MealAnswerRepository $mealAnswerRepository,
    ) {
    }

    public function people(Event $event): array
    {
        return Vec\map($this->unanswered($event, Vec\map($this->guestMenu->menu($event), static fn (array $course): string => $course['id'])), static fn (array $one): Guest => $one['person']);
    }

    public function stillOpen(Event $event, DateTimeImmutable $at): array
    {
        $closes = [];

        foreach ($this->guestMenu->menu($event) as $course) {
            $close = new DateTimeImmutable($course['picksClose']['at']);

            if ($close > $at) {
                $closes[$course['id']] = $close;
            }
        }

        return Vec\map(
            $this->unanswered($event, Vec\keys($closes)),
            static fn (array $one): array => ['person' => $one['person'], 'by' => Iter\first(Vec\sort(Vec\map($one['courses'], static fn (string $course): DateTimeImmutable => $closes[$course]))) ?? $at],
        );
    }

    /**
     * @param list<string> $asked
     *
     * @return list<array{person: Guest, courses: non-empty-list<string>}> each person coming with one of these courses unanswered, and which
     */
    private function unanswered(Event $event, array $asked): array
    {
        if ([] === $asked) {
            return [];
        }

        $coming = $this->headcountCalculator->coming($event);
        $answered = Dict\map(
            Dict\group_by($this->mealAnswerRepository->findFor($coming), static fn (MealAnswer $answer): string => $answer->getPerson()->getId()->toRfc4122()),
            static fn (array $answers): array => Vec\map($answers, static fn (MealAnswer $answer): string => $answer->getCourse()->getId()->toRfc4122()),
        );
        $left = [];

        foreach ($coming as $person) {
            $courses = Vec\filter($asked, static fn (string $course): bool => !Iter\contains($answered[$person->getId()->toRfc4122()] ?? [], $course));

            if ([] !== $courses) {
                $left[] = ['person' => $person, 'courses' => $courses];
            }
        }

        return $left;
    }
}
