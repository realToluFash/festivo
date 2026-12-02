<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\ServingTable;
use App\Entity\Event;
use App\Entity\GuestRequest;
use App\Entity\ServicePlate;
use App\Enum\ItemState;
use App\Enum\PlateStage;
use App\Enum\RequestKind;
use App\Enum\SentBackReason;
use App\Repository\GuestRequestRepository;
use App\Repository\ServicePlateRepository;
use Closure;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** @phpstan-type TableWait array{key: string, wait: ?int, behind: bool, behindSince: ?DateTimeImmutable} */
final readonly class RoomWaits
{
    public const int BEHIND_MINUTES = 20;

    public const int REQUEST_ALERT_MINUTES = 5;

    public function __construct(
        private ServingTables $servingTables,
        private ServicePlateRepository $servicePlateRepository,
        private GuestRequestRepository $guestRequestRepository,
        private ServiceRead $serviceRead,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{tables: list<array{key: string, wait: ?int, behind: bool}>, sections: list<array{id: string, behind: bool}>, behindAfter: int, alerts: ?list<array<string, mixed>>} alerts only for the floor lead */
    public function of(Event $event, bool $manage): array
    {
        $now = $this->clock->now();
        $tables = $this->servingTables->of($event);
        $plates = $this->servicePlateRepository->findOnEvent($event);
        $atTable = Dict\group_by($plates, static fn (ServicePlate $plate): string => $plate->getTableKey());
        $states = [];
        $statesOf = function (ServicePlate $plate) use (&$states): array {
            return $states[$plate->getCourse()->getId()->toRfc4122()] ??= $this->serviceRead->states($plate->getCourse());
        };
        $waits = Dict\from_entries(Vec\map($tables, static fn (ServingTable $table): array => [
            $table->key,
            self::waitOf($table->key, $atTable[$table->key] ?? [], $statesOf, $now),
        ]));
        $sections = [];

        foreach ($tables as $table) {
            if (null === $table->section) {
                continue;
            }

            $id = $table->section->getId()->toRfc4122();
            $sections[$id] ??= ['id' => $id, 'name' => $table->section->getName(), 'behind' => false, 'longest' => null, 'since' => null];
            $wait = $waits[$table->key];
            $behindSince = $wait['behindSince'];

            if (null !== $behindSince) {
                $sections[$id]['behind'] = true;
                $longest = $sections[$id]['longest'];
                $sections[$id]['longest'] = null === $longest || ($wait['wait'] ?? 0) > ($longest['wait'] ?? 0) ? $wait : $longest;
                $first = $sections[$id]['since'];
                $sections[$id]['since'] = null === $first || $behindSince < $first ? $behindSince : $first;
            }
        }

        $sections = Vec\values($sections);

        return [
            'tables' => Vec\map(Vec\values($waits), static fn (array $one): array => ['key' => $one['key'], 'wait' => $one['wait'], 'behind' => $one['behind']]),
            'sections' => Vec\map($sections, static fn (array $one): array => ['id' => $one['id'], 'behind' => $one['behind']]),
            'behindAfter' => self::BEHIND_MINUTES,
            'alerts' => $manage ? $this->alerts($event, $sections, $plates, $now) : null,
        ];
    }

    /**
     * @param list<ServicePlate>                              $plates
     * @param Closure(ServicePlate): array<string, ItemState> $statesOf
     *
     * @return TableWait
     */
    public static function waitOf(string $key, array $plates, Closure $statesOf, DateTimeImmutable $now): array
    {
        $waiting = Vec\filter($plates, static fn (ServicePlate $plate): bool => PlateStage::Served !== $plate->getStage() && !ServiceRules::isHeld($plate, $statesOf($plate)));

        if ([] === $waiting) {
            return ['key' => $key, 'wait' => null, 'behind' => false, 'behindSince' => null];
        }

        $since = Iter\first(Vec\sort(Vec\map($waiting, self::madeAt(...)))) ?? $now;
        $wait = (int) Math\floor(($now->getTimestamp() - $since->getTimestamp()) / 60);
        $onItsWay = Iter\any($waiting, static fn (ServicePlate $plate): bool => PlateStage::OnItsWay === $plate->getStage());
        $behind = $wait >= self::BEHIND_MINUTES && !$onItsWay;

        return ['key' => $key, 'wait' => $wait, 'behind' => $behind, 'behindSince' => $behind ? self::behindSince($since, $plates) : null];
    }

    /**
     * Behind starts twenty minutes into the wait, or again when the last plate on its way to the table leaves On its way.
     *
     * @param list<ServicePlate> $plates
     */
    private static function behindSince(DateTimeImmutable $since, array $plates): DateTimeImmutable
    {
        $starts = [$since->modify('+' . self::BEHIND_MINUTES . ' minutes')];

        foreach ($plates as $plate) {
            $steps = $plate->getSteps();

            foreach ($steps as $at => $step) {
                if ($at > 0 && PlateStage::OnItsWay->value === $steps[$at - 1]['stage']) {
                    $starts[] = new DateTimeImmutable($step['at']);
                }
            }
        }

        return Iter\last(Vec\sort($starts)) ?? $starts[0];
    }

    public static function madeAt(ServicePlate $plate): DateTimeImmutable
    {
        return $plate->getOwedAt() ?? new DateTimeImmutable($plate->getSteps()[0]['at']);
    }

    /**
     * @param list<array{id: string, name: string, behind: bool, longest: ?TableWait, since: ?DateTimeImmutable}> $sections
     * @param list<ServicePlate>                                                                                  $plates
     *
     * @return list<array<string, mixed>>
     */
    private function alerts(Event $event, array $sections, array $plates, DateTimeImmutable $now): array
    {
        $alerts = [];

        foreach ($sections as $section) {
            $longest = $section['longest'];

            if (null !== $longest && null !== $section['since']) {
                $alerts[] = ['kind' => 'behind', 'id' => 'behind:' . $section['id'], 'table' => $longest['key'], 'section' => ['id' => $section['id'], 'name' => $section['name']], 'wait' => $longest['wait'], 'since' => $section['since']];
            }
        }

        $requests = Vec\filter(
            $this->guestRequestRepository->findOnEvent($event),
            static fn (GuestRequest $request): bool => !$request->isClosed() && RequestKind::Moment !== $request->getKind(),
        );

        foreach ($requests as $request) {
            $due = $request->getOpenedAt()->modify('+' . self::REQUEST_ALERT_MINUTES . ' minutes');

            if ($due <= $now) {
                $alerts[] = ['kind' => 'request', 'id' => 'request:' . $request->getId()->toRfc4122(), 'table' => $request->getTableKey(), 'request' => $request->getId()->toRfc4122(), 'words' => $request->getWords(), 'since' => $due];
            }
        }

        foreach ($plates as $plate) {
            $sent = $plate->getSentBack();
            $last = $sent[Iter\count($sent) - 1] ?? null;

            if (null !== $last && SentBackReason::AllergyConcern->value === $last['reason'] && PlateStage::Served !== $plate->getStage()) {
                $alerts[] = ['kind' => 'allergy', 'id' => 'allergy:' . $plate->getId()->toRfc4122(), 'table' => $plate->getTableKey(), 'plate' => $plate->getId()->toRfc4122(), 'guestId' => $plate->getGuest()->getId()->toRfc4122(), 'since' => new DateTimeImmutable($last['at'])];
            }
        }

        $newestFirst = Vec\sort($alerts, static fn (array $a, array $b): int => $b['since'] <=> $a['since'] ?: $a['id'] <=> $b['id']);

        return Vec\map($newestFirst, static fn (array $alert): array => [...$alert, 'since' => $alert['since']->format(\DATE_RFC3339_EXTENDED)]);
    }
}
