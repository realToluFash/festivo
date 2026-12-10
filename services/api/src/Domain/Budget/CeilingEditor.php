<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Audit\Auditor;
use App\Entity\BudgetCeiling;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\CostCategory;
use App\Repository\BudgetCeilingRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Every ceiling at once, as the form saves them, under the event's row lock so an amount is checked against the currency the event has when it is stored.
 *
 * @phpstan-import-type Sent from CeilingRules
 */
final readonly class CeilingEditor
{
    public const string SET = 'budget_ceiling.set';

    public const string CLEARED = 'budget_ceiling.cleared';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private BudgetCeilingRepository $budgetCeilingRepository,
        private CeilingRules $ceilingRules,
        private BudgetPublisher $budgetPublisher,
        private Auditor $auditor,
    ) {
    }

    /** @param Sent $sent */
    public function set(Event $event, array $sent, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $sent, $by): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $ceilings = $this->ceilingRules->ceilings($sent, $event->getCurrency());
            $wanted = [...null === $ceilings->wholeMinor ? [] : ['' => $ceilings->wholeMinor], ...$ceilings->categoryMinor];
            $held = [];

            foreach ($this->budgetCeilingRepository->findOnEvent($event) as $ceiling) {
                $key = $ceiling->getCategory()?->value ?? '';

                if (!isset($wanted[$key])) {
                    $this->entityManager->remove($ceiling);
                } else {
                    $ceiling->setAmountMinor($wanted[$key]);
                    $held[$key] = true;
                }
            }

            foreach ($wanted as $key => $minor) {
                if (!isset($held[$key])) {
                    $this->entityManager->persist(new BudgetCeiling($event, '' === $key ? null : CostCategory::from($key), $minor));
                }
            }

            $this->auditor->record([] === $wanted ? self::CLEARED : self::SET, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName());
            $this->entityManager->flush();
        });
        $this->budgetPublisher->publish($event);
    }
}
