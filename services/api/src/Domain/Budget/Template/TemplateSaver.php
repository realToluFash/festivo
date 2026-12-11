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
use App\Locale\VisibleText;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetMarkupRepository;
use App\Repository\BudgetTemplateRepository;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Save as template (sc-96, Decided 17 Oct): the name trimmed, required, at most 80 characters and unique in the organisation ignoring case; the costs and their rates in the budget's currency, never a quantity. */
final readonly class TemplateSaver
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private BudgetLineRepository $budgetLineRepository,
        private BudgetMarkupRepository $markupRepository,
        private BudgetTemplateRepository $templateRepository,
        private BudgetSources $budgetSources,
        private TranslatorInterface $translator,
    ) {
    }

    public function save(Event $event, ?string $name, User $by): BudgetTemplate
    {
        $name = Str\trim($name ?? '');
        $organisation = $event->getOrganisation();

        if ('' === $name) {
            throw $this->nameRefusal('validation.budget_template_name_required');
        }

        if (VisibleText::tooLong($name, BudgetTemplate::NAME_MAXIMUM)) {
            throw $this->nameRefusal('validation.budget_template_name_too_long', ['{max}' => (string) BudgetTemplate::NAME_MAXIMUM]);
        }

        $lines = $this->budgetLineRepository->findOnEvent($event);

        if ([] === $lines) {
            throw new ApiException(ErrorCode::BudgetHasNoCosts, 'budget.has_no_costs');
        }

        if ($this->templateRepository->nameTaken($organisation, $name)) {
            throw $this->nameRefusal('validation.budget_template_name_taken');
        }

        $margin = $this->budgetSources->seesMargin($event, $by);
        $markups = $margin ? $this->markupRepository->findOnEvent($event) : [];
        $template = new BudgetTemplate($organisation, $name, $event->getType(), $event->getCurrency());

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
            throw $this->nameRefusal('validation.budget_template_name_taken');
        }

        return $template;
    }

    /** @param array<string, string> $parameters */
    private function nameRefusal(string $key, array $parameters = []): ApiException
    {
        return ApiException::validation([[
            'propertyPath' => 'name',
            'message' => $this->translator->trans($key, $parameters),
            'code' => ErrorCode::ValidationFailed->value,
        ]]);
    }
}
