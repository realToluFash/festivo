<?php

declare(strict_types=1);

namespace App\Domain\Menu\Pick;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\NeedKind;
use Psl\Iter;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * Dietary needs on the Menu (sc-3916), weighed by the meal step's own rule (sc-3907), never a second one.
 *
 * @phpstan-import-type OfferedCourse from GuestMenu
 *
 * @phpstan-type CourseLine array{course: string, name: string, answer: 'choose', suits: int}|array{course: string, name: string, answer: 'same', dish: string, suits: bool}
 * @phpstan-type NeedRow array{kind: string, code: string, count: int, names: ?list<string>, courses: list<CourseLine>}
 * @phpstan-type OtherPerson array{name: string, words: list<string>}
 */
final readonly class RoomNeeds
{
    private const array WEIGHED = [NeedKind::Allergen, NeedKind::Diet];

    public function __construct(
        private HeadcountCalculator $headcountCalculator,
        private GuestNeedsRecord $guestNeedsRecord,
        private GuestMenu $guestMenu,
        private TranslatorInterface $translator,
    ) {
    }

    /** @return array{coming: int, names: bool, rows: list<NeedRow>, other: ?array{count: int, people: ?list<OtherPerson>}} without `$names` no one is named */
    public function of(Event $event, bool $names): array
    {
        $coming = $this->headcountCalculator->coming($event);
        $needs = $this->guestNeedsRecord->of($coming);
        $courses = Vec\filter($this->guestMenu->offered($event), static fn (array $course): bool => [] !== $course['dishes']);
        $rows = [];
        $others = [];

        foreach (self::WEIGHED as $kind) {
            foreach ($kind->codes() as $code) {
                if (NeedKind::OTHER === $code) {
                    continue;
                }

                $people = Vec\filter($coming, static fn (Guest $person): bool => Iter\contains($needs[$person->getId()->toRfc4122()]->codesOf($kind), $code));

                if ([] === $people) {
                    continue;
                }

                $rows[] = [
                    'kind' => $kind->value,
                    'code' => $code,
                    'count' => Iter\count($people),
                    'names' => $names ? Vec\map($people, $this->nameOf(...)) : null,
                    'courses' => Vec\map($courses, static fn (array $course): array => self::line($course, $kind, $code)),
                ];
            }
        }

        foreach ($coming as $person) {
            $theirs = $needs[$person->getId()->toRfc4122()];
            $words = Vec\filter_nulls(Vec\map(self::WEIGHED, $theirs->otherOf(...)));

            if ([] !== $words) {
                $others[] = ['name' => $this->nameOf($person), 'words' => $words];
            }
        }

        return [
            'coming' => Iter\count($coming),
            'names' => $names,
            'rows' => $rows,
            'other' => [] === $others ? null : [
                'count' => Iter\count(Vec\flat_map($others, static fn (array $one): array => $one['words'])),
                'people' => $names ? $others : null,
            ],
        ];
    }

    /**
     * @param OfferedCourse $course
     *
     * @return CourseLine
     */
    private static function line(array $course, NeedKind $kind, string $code): array
    {
        if ('same' === $course['answer']) {
            $dish = $course['dishes'][0];

            return [
                'course' => $course['id'],
                'name' => $course['name'],
                'answer' => 'same',
                'dish' => $dish['name'],
                'suits' => Iter\any(OfferedPlate::of($dish), static fn (OfferedPlate $plate): bool => $plate->suits($kind, $code)),
            ];
        }

        return [
            'course' => $course['id'],
            'name' => $course['name'],
            'answer' => 'choose',
            'suits' => Iter\count(Vec\filter(
                Vec\flat_map($course['dishes'], OfferedPlate::of(...)),
                static fn (OfferedPlate $plate): bool => $plate->suits($kind, $code),
            )),
        ];
    }

    private function nameOf(Guest $person): string
    {
        return $person->getFullName() ?? $this->translator->trans('seating.companion_of', ['{name}' => $person->getHost()?->getFullName() ?? '']);
    }
}
