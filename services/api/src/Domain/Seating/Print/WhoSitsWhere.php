<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Repository\SeatAssignmentRepository;
use Collator;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * Who sits where (sc-5031). An unnamed companion is tied to their host by the guest record, never by the printed "Guest of …" words.
 *
 * @phpstan-type Line array{name: string, where: string, section: ?string}
 * @phpstan-type Seated array{line: Line, guest: Guest, place: string, seat: int}
 */
final readonly class WhoSitsWhere
{
    public function __construct(
        private SeatAssignmentRepository $assignmentRepository,
        private TranslatorInterface $translator,
    ) {
    }

    /** @return list<Line> */
    public function lines(SeatingPlan $plan, string $locale): array
    {
        $seated = Vec\map($this->assignmentRepository->findInPlan($plan), fn (SeatAssignment $assignment): array => $this->seated($assignment, $locale));
        $unnamed = Vec\filter($seated, static fn (array $one): bool => self::isUnnamed($one['guest']));
        $named = Vec\filter($seated, static fn (array $one): bool => !self::isUnnamed($one['guest']));
        $companions = Dict\map(
            Dict\group_by($unnamed, static fn (array $one): string => self::hostOf($one['guest'])->getId()->toRfc4122()),
            static fn (array $party): array => Vec\sort($party, self::byPlace(...)),
        );
        $seatedIds = Dict\from_entries(Vec\map($named, static fn (array $one): array => [$one['guest']->getId()->toRfc4122(), true]));
        $hosts = Dict\from_entries(Vec\map($unnamed, static fn (array $one): array => [self::hostOf($one['guest'])->getId()->toRfc4122(), self::hostOf($one['guest'])]));

        $blocks = [
            ...Vec\map($named, static fn (array $one): array => [
                'key' => $one['line']['name'],
                'seated' => [$one, ...$companions[$one['guest']->getId()->toRfc4122()] ?? []],
            ]),
            ...Vec\values(Dict\map_with_key(
                Dict\filter_keys($companions, static fn (string $host): bool => !Iter\contains_key($seatedIds, $host)),
                static fn (string $host, array $party): array => ['key' => $hosts[$host]->getFullName() ?? '', 'seated' => $party],
            )),
        ];

        $collator = new Collator($locale);
        $collator->setStrength(Collator::PRIMARY);

        return Vec\flat_map(
            Vec\sort($blocks, static fn (array $a, array $b): int => (int) $collator->compare($a['key'], $b['key']) ?: self::byPlace($a['seated'][0], $b['seated'][0])),
            static fn (array $block): array => Vec\map($block['seated'], static fn (array $one): array => $one['line']),
        );
    }

    /** @return Seated */
    private function seated(SeatAssignment $assignment, string $locale): array
    {
        $place = $assignment->getPlace();
        $guest = $assignment->getGuest();
        $name = match (true) {
            $place instanceof SeatingTable => $place->getName(),
            $place instanceof SeatingRow => $this->word('row_name', $locale, ['label' => $place->getLabel()]),
            $place instanceof SeatingSeat => $place->getName(),
        };

        return [
            'line' => [
                'name' => $guest->getFullName() ?? $this->translator->trans('seating.companion_of', ['name' => $guest->getHost()?->getFullName() ?? ''], 'messages', $locale),
                'where' => $place instanceof SeatingRow ? $this->word('row_seat', $locale, ['label' => $place->getLabel(), 'n' => $assignment->getSeat()]) : $name,
                'section' => $place->getSection()?->getName(),
            ],
            'guest' => $guest,
            'place' => $name,
            'seat' => $assignment->getSeat(),
        ];
    }

    /**
     * @param Seated $a
     * @param Seated $b
     */
    private static function byPlace(array $a, array $b): int
    {
        return \strnatcasecmp($a['place'], $b['place']) ?: $a['seat'] <=> $b['seat'];
    }

    private static function isUnnamed(Guest $guest): bool
    {
        return null === $guest->getFullName() && null !== $guest->getHost();
    }

    private static function hostOf(Guest $companion): Guest
    {
        return $companion->getHost() ?? throw new LogicException('An unnamed companion has a host.');
    }

    /** @param array<string, int|string> $parameters */
    private function word(string $key, string $locale, array $parameters): string
    {
        return $this->translator->trans('seating_print.' . $key, $parameters, 'messages', $locale);
    }
}
