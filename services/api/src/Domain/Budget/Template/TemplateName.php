<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Entity\BudgetTemplate;
use App\Entity\Organisation;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use App\Repository\BudgetTemplateRepository;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A template's name rule (sc-96, Decided 17 Oct), for saving and renaming alike (sc-2016): trimmed, required, at most 80 characters, and unique in the organisation ignoring case. */
final readonly class TemplateName
{
    public function __construct(
        private BudgetTemplateRepository $templateRepository,
        private TranslatorInterface $translator,
    ) {
    }

    /** The name trimmed, or `validation_failed` on `name` when blank or too long. */
    public function shaped(?string $name): string
    {
        $name = Str\trim($name ?? '');

        if ('' === $name) {
            throw $this->nameRefusal('validation.budget_template_name_required');
        }

        if (VisibleText::tooLong($name, BudgetTemplate::NAME_MAXIMUM)) {
            throw $this->nameRefusal('validation.budget_template_name_too_long', ['{max}' => (string) BudgetTemplate::NAME_MAXIMUM]);
        }

        return $name;
    }

    /** `validation_failed` on `name` when another template of the organisation has it; a template's own name is never taken by itself. */
    public function requireFree(Organisation $organisation, string $name, ?BudgetTemplate $own = null): void
    {
        if ($this->templateRepository->nameTaken($organisation, $name, $own)) {
            throw $this->taken();
        }
    }

    public function taken(): ApiException
    {
        return $this->nameRefusal('validation.budget_template_name_taken');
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
