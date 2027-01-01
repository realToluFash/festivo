<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Enum\WhatsAppCategory;
use Psl\Dict;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class WhatsAppChangeTemplate
{
    public const int MAXIMUM_PARAMETER_LENGTH = 1024;

    public function __construct(
        private WhatsAppApprovals $approvals,
        #[Autowire(env: 'WHATSAPP_CHANGE_TEMPLATE')]
        public string $name,
    ) {
    }

    /** @return array<string, WhatsAppCategory> */
    public function utilityCategories(): array
    {
        return Dict\filter(
            $this->approvals->categories($this->name),
            static fn (WhatsAppCategory $category): bool => WhatsAppCategory::Utility === $category,
        );
    }

    public function hasUtilityAtHandOver(string $locale): ?bool
    {
        $categories = $this->approvals->categoriesAtHandOver($this->name);

        return null === $categories ? null : WhatsAppCategory::Utility === ($categories[$locale] ?? null);
    }
}
