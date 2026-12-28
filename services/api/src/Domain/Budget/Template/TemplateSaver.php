<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Entity\BudgetTemplate;
use App\Entity\BudgetTemplateLine;
use App\Entity\BudgetTemplateMarkup;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetMarkupRepository;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;

/** Save as template (sc-96, Decided 17 Oct): the name trimmed, required, at most 80 characters and unique in the organisation ignoring case; the costs and their rates in the budget's currency, never a quantity. */
final readonly class TemplateSaver
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private BudgetLineRepository $budgetLineRepository,
        private BudgetMarkupRepository $markupRepository,
        private TemplateName $templateName,
        private BudgetSources $budgetSources,
    ) {
    }

    public function save(Event $event, ?string $name, User $by): BudgetTemplate
    {
        $name = $this->templateName->shaped($name);
        $organisation = $event->getOrganisation();
        $lines = $this->budgetLineRepository->findOnEvent($event);

        if ([] === $lines) {
            throw new ApiException(ErrorCode::BudgetHasNoCosts, 'budget.has_no_costs');
        }

        $this->templateName->requireFree($organisation, $name);

        $margin = $this->budgetSources->seesMargin($event, $by);
        $markups = $margin ? $this->markupRepository->findOnEvent($event) : [];
        $template = new BudgetTemplate($organisation, $name, $event->getType(), $event->getCurrency(), $by);

        try {
            $this->entityManager->wrapInTransaction(function () use ($template, $lines, $markups, $margin): void {
                $this->entityManager->persist($template);

                foreach ($lines as $line) {
                    $this->entityManager->persist(new BudgetTemplateLine(
                        $template,
                        $line->getLabel(),
                        $line->getCategory(),
                        $line->getBasis(),
                        $line->getPriceMinor(),
                        $margin ? $line->getMarkupTenths() : null,
                        $margin ? $line->getClientPriceMinor() : null,
                    ));
                }

                foreach ($markups as $markup) {
                    $this->entityManager->persist(new BudgetTemplateMarkup($template, $markup->getCategory(), $markup->getMarkupTenths()));
                }

                $this->entityManager->flush();
            });
        } catch (UniqueConstraintViolationException) {
            throw $this->templateName->taken();
        }

        return $template;
    }
}
