<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Service\Model\ServingTable;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestRequest;
use App\Entity\SeatingSection;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Enum\HeldChoice;
use App\Enum\ItemState;
use App\Enum\PlateStage;
use App\Enum\RequestKind;
use App\Enum\SentBackReason;
use App\Repository\GuestRequestRepository;
use App\Repository\ServiceItemRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceSectionBehindRepository;
use Closure;
use DateTimeImmutable;
use LogicException;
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
        private ServiceItemRepository $serviceItemRepository,
        private ServiceSectionBehindRepository $serviceSectionBehindRepository,
        private CourseFigures $courseFigures,
        private GuestNeedsRecord $guestNeedsRecord,
        private ClockInterface $clock,
    ) {
    }

    /**
     * @param ?array{alerts: list<array<string, mixed>>, ...} $figures the current course's from CourseFigures, when the caller has them already
     *
     * @return array{tables: list<array{key: string, wait: ?int, behind: bool}>, sections: list<array{id: ?string, behind: bool}>, behindAfter: int, alerts: ?list<array<string, mixed>>} tables in no section are one section with no id; alerts only for the floor lead
     */
    public function of(Event $event, bool $manage, ?array $figures = null): array
    {
        $now = $this->clock->now();
        $tables = $this->servingTables->of($event);
        $plates = $this->servicePlateRepository->findOnEvent($event);
        $atTable = Dict\group_by($plates, static fn (ServicePlate $plate): string => $plate->getTableKey());
        $items = [];
        $itemsOf = function (ServicePlate $plate) use (&$items): array {
            return $items[$plate->getCourse()->getId()->toRfc4122()] ??= Dict\from_entries(Vec\map(
                $this->serviceItemRepository->findOfCourse($plate->getCourse()),
                static fn (ServiceItem $item): array => [$item->getItemKey(), $item],
            ));
        };
        $waits = Dict\from_entries(Vec\map($tables, static fn (ServingTable $table): array => [
            $table->key,
            self::waitOf($table->key, $atTable[$table->key] ?? [], $itemsOf, $now),
        ]));
        $sections = [];

        foreach ($tables as $table) {
            $sectionId = $table->section?->getId()->toRfc4122();
            $id = $sectionId ?? '';
            $sections[$id] ??= ['id' => $sectionId, 'section' => $table->section, 'name' => $table->section?->getName(), 'behind' => false, 'longest' => null, 'since' => null];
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

        $behind = [];

        foreach ($sections as $id => $section) {
            if (null !== $section['since']) {
                $sections[$id]['since'] = $this->serviceSectionBehindRepository->keep($event, $section['section'], $section['since']);
                $behind[] = $section['id'];
            }
        }

        $this->serviceSectionBehindRepository->forgetAllBut($event, $behind);
        $sections = Vec\values($sections);

        return [
            'tables' => Vec\map(Vec\values($waits), static fn (array $one): array => ['key' => $one['key'], 'wait' => $one['wait'], 'behind' => $one['behind']]),
            'sections' => Vec\map($sections, static fn (array $one): array => ['id' => $one['id'], 'behind' => $one['behind']]),
            'behindAfter' => self::BEHIND_MINUTES,
            'alerts' => $manage ? $this->alerts($event, $tables, $sections, $plates, ($figures ?? $this->courseFigures->of($event, $now))['alerts'] ?? [], $now) : null,
        ];
    }

    /**
     * @param list<ServicePlate>                                $plates
     * @param Closure(ServicePlate): array<string, ServiceItem> $itemsOf the course's items by key
     *
     * @return TableWait
     */
    public static function waitOf(string $key, array $plates, Closure $itemsOf, DateTimeImmutable $now): array
    {
        $statesOf = static fn (ServicePlate $plate): array => Dict\map($itemsOf($plate), static fn (ServiceItem $item): ItemState => $item->getState());
        $waiting = Vec\filter($plates, static fn (ServicePlate $plate): bool => PlateStage::Served !== $plate->getStage() && !ServiceRules::isHeld($plate, $statesOf($plate)));

        if ([] === $waiting) {
            return ['key' => $key, 'wait' => null, 'behind' => false, 'behindSince' => null];
        }

        $since = Iter\first(Vec\sort(Vec\map($waiting, self::madeAt(...)))) ?? $now;
        $wait = (int) Math\floor(($now->getTimestamp() - $since->getTimestamp()) / 60);
        $onItsWay = Iter\any($waiting, static fn (ServicePlate $plate): bool => PlateStage::OnItsWay === $plate->getStage());
        $behind = $wait >= self::BEHIND_MINUTES && !$onItsWay;

        return ['key' => $key, 'wait' => $wait, 'behind' => $behind, 'behindSince' => $behind ? self::behindSince($waiting, $plates, $itemsOf) : null];
    }

    /**
     * A plate held past its twenty minutes makes the table Behind only once its hold lifts.
     *
     * @param list<ServicePlate>                                $waiting
     * @param list<ServicePlate>                                $plates
     * @param Closure(ServicePlate): array<string, ServiceItem> $itemsOf
     */
    private static function behindSince(array $waiting, array $plates, Closure $itemsOf): DateTimeImmutable
    {
        $starts = Vec\map($waiting, static function (ServicePlate $plate) use ($itemsOf): DateTimeImmutable {
            $start = self::madeAt($plate)->modify('+' . self::BEHIND_MINUTES . ' minutes');
            $lifted = self::holdLiftedAt($plate, $itemsOf($plate));

            return null !== $lifted && $lifted > $start ? $lifted : $start;
        });
        $start = Iter\first(Vec\sort($starts)) ?? throw new LogicException('A table is Behind only with a plate waiting.');

        foreach ($plates as $plate) {
            $steps = $plate->getSteps();

            foreach ($steps as $at => $step) {
                $left = new DateTimeImmutable($step['at']);

                if ($at > 0 && PlateStage::OnItsWay->value === $steps[$at - 1]['stage'] && $left > $start) {
                    $start = $left;
                }
            }
        }

        return $start;
    }

    /** @param array<string, ServiceItem> $items */
    private static function holdLiftedAt(ServicePlate $plate, array $items): ?DateTimeImmutable
    {
        if (!$plate->isOrder() || $plate->isOwed() || PlateStage::ToServe !== $plate->getStage()) {
            return null;
        }

        $ready = Vec\filter($plate->getItems(), static fn (array $item): bool => ItemState::Preparing !== ($items[$item['key']] ?? null)?->getState());
        $marks = Vec\map($ready, static fn (array $item): ?DateTimeImmutable => ($items[$item['key']] ?? null)?->getChangedAt());

        if (HeldChoice::WhatsReadyNow === $plate->getChoice()) {
            return Iter\contains($marks, null) ? null : Iter\first(Vec\sort(Vec\filter_nulls($marks)));
        }

        return Iter\last(Vec\sort(Vec\filter_nulls($marks)));
    }

    public static function madeAt(ServicePlate $plate): DateTimeImmutable
    {
        return $plate->getOwedAt() ?? new DateTimeImmutable($plate->getSteps()[0]['at']);
    }

    /**
     * @param list<ServingTable>                                                                                                              $tables
     * @param list<array{id: ?string, section: ?SeatingSection, name: ?string, behind: bool, longest: ?TableWait, since: ?DateTimeImmutable}> $sections
     * @param list<ServicePlate>                                                                                                              $plates
     * @param list<array<string, mixed>>                                                                                                      $more     the alerts only the current course's figures raise (sc-34107)
     *
     * @return list<array<string, mixed>>
     */
    private function alerts(Event $event, array $tables, array $sections, array $plates, array $more, DateTimeImmutable $now): array
    {
        $alerts = $more;

        foreach ($sections as $section) {
            $longest = $section['longest'];

            if (null !== $longest && null !== $section['since']) {
                $alerts[] = ['kind' => 'behind', 'id' => 'behind:' . ($section['id'] ?? 'none'), 'table' => $longest['key'], 'section' => null === $section['id'] ? null : ['id' => $section['id'], 'name' => $section['name']], 'wait' => $longest['wait'], 'since' => $section['since']];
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

        $concerns = Vec\filter($plates, static function (ServicePlate $plate): bool {
            $sent = $plate->getSentBack();
            $last = $sent[Iter\count($sent) - 1] ?? null;

            return null !== $last && SentBackReason::AllergyConcern->value === $last['reason'] && PlateStage::Served !== $plate->getStage();
        });
        $needs = [] === $concerns ? [] : $this->guestNeedsRecord->of(Vec\map($concerns, static fn (ServicePlate $plate): Guest => $plate->getGuest()));

        $seats = Dict\from_entries(Vec\flat_map($tables, static fn (ServingTable $table): array => Vec\map(
            $table->guests,
            static fn (array $at): array => [$at['guest']->getId()->toRfc4122(), $at['seat']],
        )));

        foreach ($concerns as $plate) {
            $sent = $plate->getSentBack();
            $guest = $plate->getGuest();
            $id = $guest->getId()->toRfc4122();
            $alerts[] = ['kind' => 'allergy', 'id' => 'allergy:' . $plate->getId()->toRfc4122(), 'table' => $plate->getTableKey(), 'plate' => $plate->getId()->toRfc4122(), 'guest' => ['id' => $id, 'name' => $guest->getFullName(), 'seat' => $seats[$id] ?? null, 'flags' => ServiceRules::flags($needs[$id] ?? GuestNeeds::none())], 'since' => new DateTimeImmutable($sent[Iter\count($sent) - 1]['at'])];
        }

        $newestFirst = Vec\sort($alerts, static fn (array $a, array $b): int => $b['since'] <=> $a['since'] ?: $a['id'] <=> $b['id']);

        return Vec\map($newestFirst, static fn (array $alert): array => [...$alert, 'since' => $alert['since']->format(\DATE_RFC3339_EXTENDED)]);
    }
}
