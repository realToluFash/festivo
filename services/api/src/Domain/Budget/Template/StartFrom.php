<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Audit\Auditor;
use App\Domain\Budget\BudgetEditor;
use App\Domain\Budget\BudgetPublisher;
use App\Domain\Budget\Model\BudgetSource;
use App\Domain\Budget\Model\SourceLine;
use App\Entity\BudgetLine;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\BudgetLineRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;

/** A budget started from an earlier one (sc-96): only while it has no costs, so a source never adds to lines already there. Each line is a new one, so nothing links it back to its source. */
final readonly class StartFrom
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private BudgetLineRepository $budgetLineRepository,
        private BudgetSources $budgetSources,
        private BudgetPublisher $budgetPublisher,
        private Auditor $auditor,
    ) {
    }

    public function start(Event $event, BudgetSource $source, User $by): void
    {
        $lines = $this->budgetSources->lines($source, $event, $this->budgetSources->seesMargin($event, $by));

        $this->entityManager->wrapInTransaction(function () use ($event, $lines, $by): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);

            if ($this->budgetLineRepository->anyOnEvent($event)) {
                throw new ApiException(ErrorCode::BudgetHasCosts, 'budget.has_costs');
            }

            foreach ($lines as $sourced) {
                $line = self::copied($event, $sourced);
                $this->entityManager->persist($line);
                $this->auditor->record(BudgetEditor::ADDED, 'BudgetLine', $line->getId(), Actor::User, $by->getId(), $by->getName());
            }

            $this->entityManager->flush();
        });
        $this->budgetPublisher->publish($event);
    }

    private static function copied(Event $event, SourceLine $sourced): BudgetLine
    {
        $line = new BudgetLine($event, $sourced->label, $sourced->category, $sourced->basis, $sourced->rateMinor, null);

        if (null !== $sourced->clientPriceMinor) {
            $line->chargeAt($sourced->clientPriceMinor);
        } elseif (null !== $sourced->markupTenths) {
            $line->chargeWithMarkup($sourced->markupTenths);
        }

        return $line;
    }
}
