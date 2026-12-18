<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Enum\WhatsAppCategory;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Reminders to answer's page-only WhatsApp template (sc-181859): usable in a language only while Meta has it approved there as Utility, never paused, disabled or Marketing. */
final readonly class WhatsAppReminderTemplate
{
    public function __construct(
        private WhatsAppApprovals $approvals,
        #[Autowire(env: 'WHATSAPP_ANSWER_REMINDER_TEMPLATE')]
        public string $name,
    ) {
    }

    public function available(string $locale): bool
    {
        return WhatsAppCategory::Utility === ($this->approvals->categories($this->name)[$locale] ?? null);
    }

    /** Null when Meta could not be asked. */
    public function availableAtHandOver(string $locale): ?bool
    {
        $categories = $this->approvals->categoriesAtHandOver($this->name);

        return null === $categories ? null : WhatsAppCategory::Utility === ($categories[$locale] ?? null);
    }
}
