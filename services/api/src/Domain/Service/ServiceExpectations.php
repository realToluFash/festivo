<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\Expected;
use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceReplacement;
use App\Entity\ServiceTray;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\ItemMark;
use App\Enum\ItemState;
use App\Http\Exception\ApiException;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceTrayRepository;
use App\Repository\UserRepository;
use Closure;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** A write whose plates or item are no longer as its tap saw them is refused with a 409 naming each one as it is now, even where the step would be allowed from there (sc-4028). */
final readonly class ServiceExpectations
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceTrayRepository $serviceTrayRepository,
        private UserRepository $userRepository,
        private RosterNames $rosterNames,
    ) {
    }

    /** @param list<ServicePlate> $plates the plates the step acts on as they stand; on a tray's step, every plate on it */
    public function plates(Event $event, Expected $expected, array $plates, ?ServiceTray $tray = null): void
    {
        $saw = $expected->plates ?? throw self::missing();
        $now = Dict\from_entries(Vec\map($plates, static fn (ServicePlate $plate): array => [$plate->getId()->toRfc4122(), $plate]));

        foreach (Vec\keys($saw) as $id) {
            if (!isset($now[$id]) && null !== ($plate = $this->servicePlateRepository->findOneInEvent($event, $id))) {
                $now[$id] = $plate;
            }
        }

        $changed = [];
        $nameOf = $this->rosterNames->of($event);

        foreach ($now as $id => $plate) {
            $stage = $saw[$id] ?? null;
            $onTray = null === $tray ? null : $plate->getTray() === $tray;

            if ($stage !== $plate->getStage() || false === $onTray) {
                $changed[] = [
                    'plateId' => $id,
                    'guestId' => $plate->getGuest()->getId()->toRfc4122(),
                    'table' => $plate->getTableKey(),
                    'stage' => $plate->getStage()->value,
                    'onTray' => $onTray,
                    'by' => $this->lastBy($plate, $nameOf),
                ];
            }
        }

        if ([] !== $changed) {
            throw self::changed($changed);
        }
    }

    public function item(Expected $expected, ?ServiceItem $item, string $itemKey): void
    {
        $saw = $expected->item ?? throw self::missing();
        $state = $item?->getState() ?? ItemState::Ready;

        if ($saw !== $state) {
            throw self::changed([['item' => $itemKey, 'state' => $state->value, 'by' => $this->changer($item)]]);
        }
    }

    /** A kept Not on or Bring after on an item a replacement has since taken the place of (sc-59384) names the plate and what the floor lead served instead; any other mark is refused as the item run out. */
    public function replaced(ServicePlate $plate, ServiceItem $item, ServiceReplacement $replacement, ?ItemMark $mark): never
    {
        if (ItemMark::NotOn === $mark || ItemMark::BringAfter === $mark) {
            throw self::changed([[
                'plateId' => $plate->getId()->toRfc4122(),
                'guestId' => $plate->getGuest()->getId()->toRfc4122(),
                'table' => $plate->getTableKey(),
                'item' => $item->getItemKey(),
                'mark' => $mark->value,
                'instead' => null === $replacement->getWithKey() ? null : ['key' => $replacement->getWithKey(), 'name' => $replacement->getWithName()],
            ]]);
        }

        $by = ItemState::RunOut === $item->getState() ? $this->changer($item) : null;

        throw self::changed([['item' => $item->getItemKey(), 'state' => ItemState::RunOut->value, 'by' => $by]]);
    }

    /** An undo sees the plates, the tray's plates or the item its step left behind. */
    public function undoing(Event $event, string $subject, Expected $expected): void
    {
        $tray = $this->serviceTrayRepository->findOneInEvent($event, $subject);

        if (null !== $tray) {
            $this->plates($event, $expected, $this->servicePlateRepository->findOnTray($tray), $tray);

            return;
        }

        $item = Uuid::isValid($subject) ? $this->entityManager->find(ServiceItem::class, Uuid::fromString($subject)) : null;

        if ($item instanceof ServiceItem && $item->getCourse()->getEvent() === $event) {
            $this->item($expected, $item, $item->getItemKey());

            return;
        }

        $plate = $this->servicePlateRepository->findOneInEvent($event, $subject);
        $this->plates($event, $expected, null === $plate ? [] : [$plate]);
    }

    private function changer(?ServiceItem $item): ?string
    {
        if (null === $item?->getChangedAt()) {
            return null;
        }

        $event = $item->getCourse()->getEvent();

        return TrayRead::person($item->getChangedBy(), $event, $this->rosterNames->of($event))['name'] ?? null;
    }

    /** @param Closure(?User): string $nameOf */
    private function lastBy(ServicePlate $plate, Closure $nameOf): ?string
    {
        $steps = $plate->getSteps();
        $last = Iter\last($steps);

        if (null === ($last['by'] ?? null)) {
            return null;
        }

        return $nameOf($this->userRepository->find($last['by']));
    }

    /** @param list<array<string, mixed>> $changed */
    private static function changed(array $changed): ApiException
    {
        return new ApiException(ErrorCode::ServiceChanged, 'service.changed', members: ['changed' => $changed]);
    }

    private static function missing(): ApiException
    {
        return new ApiException(ErrorCode::ExpectedRequired, 'service.expected_required');
    }
}
