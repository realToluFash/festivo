<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Audit\Auditor;
use App\Domain\Budget\BudgetEditor;
use App\Domain\Budget\BudgetPublisher;
use App\Domain\Budget\MarginEditor;
use App\Domain\Budget\Model\BudgetSource;
use App\Domain\Budget\Model\SourceLine;
use App\Entity\BudgetLine;
use App\Entity\BudgetMarkup;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\CostCategory;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetMarkupRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;

/** A budget started from an earlier one (sc-96): only while it has no costs, so a source never adds to lines already there. Each line is a new one, so nothing links it back to its source; a line keeps only its own markup or price, and the source's markups for the whole budget and by category come across as this event's. */
final readonly class StartFrom
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private BudgetLineRepository $budgetLineRepository,
        private BudgetMarkupRepository $markupRepository,
        private BudgetSources $budgetSources,
        private BudgetPublisher $budgetPublisher,
        private Auditor $auditor,
    ) {
    }

    public function start(Event $event, BudgetSource $source, User $by): void
    {
        $margin = $this->budgetSources->seesMargin($event, $by) && $source->currency === $event->getCurrency();
        $lines = $this->budgetSources->lines($source, $event, $margin);
        $markups = $margin ? $this->budgetSources->markups($source) : [];

        $this->entityManager->wrapInTransaction(function () use ($event, $lines, $markups, $by): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);

            if ($this->budgetLineRepository->anyOnEvent($event)) {
                throw new ApiException(ErrorCode::BudgetHasCosts, 'budget.has_costs');
            }

            foreach ($lines as $sourced) {
                $line = self::copied($event, $sourced);
                $this->entityManager->persist($line);
                $this->auditor->record(BudgetEditor::ADDED, 'BudgetLine', $line->getId(), Actor::User, $by->getId(), $by->getName());
            }

            foreach ($markups as $category => $tenths) {
                $this->markedUp($event, '' === $category ? null : CostCategory::from($category), $tenths, $by);
            }

            $this->entityManager->flush();
        });
        $this->budgetPublisher->publish($event);
    }

    /** The source's markup for the whole budget or a category replaces this event's, so each line is charged as the preview said. */
    private function markedUp(Event $event, ?CostCategory $category, int $tenths, User $by): void
    {
        $markup = $this->markupRepository->findFor($event, $category);

        if (null === $markup) {
            $markup = new BudgetMarkup($event, $category, $tenths);
            $this->entityManager->persist($markup);
        } else {
            $markup->setMarkupTenths($tenths);
        }

        $this->auditor->record(MarginEditor::MARKUP_SET, 'BudgetMarkup', $markup->getId(), Actor::User, $by->getId(), $by->getName());
    }

    private static function copied(Event $event, SourceLine $sourced): BudgetLine
    {
        $line = new BudgetLine($event, $sourced->label, $sourced->category, $sourced->basis, $sourced->rateMinor, null);

        if (null !== $sourced->clientPriceMinor) {
            $line->chargeAt($sourced->clientPriceMinor);
        } elseif (null !== $sourced->ownMarkupTenths) {
            $line->chargeWithMarkup($sourced->ownMarkupTenths);
        }

        return $line;
    }
}
