<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Domain\Seating\Numbers\SeatingTally;
use App\Entity\Event;
use App\Entity\SeatingLayout;
use App\Entity\SeatingPlan;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\SeatingLayoutRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\SeatingTableRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;

/** An organisation's saved rooms (sc-4718). Each save, rename and delete runs under a lock on the organisation's row, so the limit and the names hold against two sent together. */
final readonly class SeatingLayouts
{
    public function __construct(
        private SeatingRules $seatingRules,
        private SeatingPlanCopier $seatingPlanCopier,
        private SeatingLayoutRepository $seatingLayoutRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatingRowRepository $seatingRowRepository,
        private SeatingSeatRepository $seatingSeatRepository,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function save(Event $event, SeatingPlan $plan, string $typed, User $by): SeatingLayout
    {
        $organisation = $event->getOrganisation();

        return $this->entityManager->wrapInTransaction(function () use ($organisation, $plan, $typed, $by): SeatingLayout {
            $this->entityManager->refresh($organisation, LockMode::PESSIMISTIC_WRITE);
            $saved = $this->seatingLayoutRepository->findInOrganisation($organisation);
            $named = $this->seatingRules->layoutName($typed, $saved);

            if (Iter\count($saved) >= SeatingLayout::PER_ORGANISATION) {
                throw new ApiException(ErrorCode::SeatingLayoutLimit, 'seating.layout_limit');
            }

            $counts = SeatingTally::of(
                $this->seatingSectionRepository->findInPlan($plan),
                $this->seatingTableRepository->findInPlan($plan),
                $this->seatingRowRepository->findInPlan($plan),
                $this->seatingSeatRepository->findInPlan($plan),
                [],
            )['plan'];

            $layout = new SeatingLayout($organisation, $named['name'], $named['nameKey'], $this->seatingPlanCopier->read($plan)->toArray(), $counts['tables'], $counts['seats'] - $counts['unusable'], $by);
            $this->entityManager->persist($layout);
            $this->entityManager->flush();

            return $layout;
        });
    }

    public function rename(SeatingLayout $layout, string $typed): void
    {
        $this->entityManager->wrapInTransaction(function () use ($layout, $typed): void {
            $this->entityManager->refresh($layout->getOrganisation(), LockMode::PESSIMISTIC_WRITE);
            $others = Vec\filter($this->seatingLayoutRepository->findInOrganisation($layout->getOrganisation()), static fn (SeatingLayout $one): bool => !$one->getId()->equals($layout->getId()));
            $named = $this->seatingRules->layoutName($typed, Vec\values($others));
            $layout->setName($named['name']);
            $layout->setNameKey($named['nameKey']);
            $this->entityManager->flush();
        });
    }

    public function delete(SeatingLayout $layout): void
    {
        $this->entityManager->remove($layout);
        $this->entityManager->flush();
    }
}
