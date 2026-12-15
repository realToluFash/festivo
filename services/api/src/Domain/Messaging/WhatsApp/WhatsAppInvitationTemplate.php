<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Enum\WhatsAppCategory;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Soirely's WhatsApp invitation (sc-45251): its two templates at Meta, with a reply-by date and without, and the category Meta approved each in per language, read from Meta and never fixed in the build. */
final readonly class WhatsAppInvitationTemplate
{
    public function __construct(
        private WhatsAppApprovals $approvals,
        #[Autowire(env: 'WHATSAPP_INVITATION_TEMPLATE')]
        private string $name,
        #[Autowire(env: 'WHATSAPP_INVITATION_NO_DATE_TEMPLATE')]
        private string $noDateName,
    ) {
    }

    public static function excludesUsNumber(?WhatsAppCategory $category, ?string $number): bool
    {
        return WhatsAppCategory::Marketing === $category && 'US' === SmsMeteredUse::countryOf($number);
    }

    public function name(bool $noDate): string
    {
        return $noDate ? $this->noDateName : $this->name;
    }

    /** @return array<string, WhatsAppCategory> */
    public function categories(bool $noDate): array
    {
        return $this->approvals->categories($this->name($noDate));
    }

    public function categoryAtHandOver(bool $noDate, string $locale): ?WhatsAppCategory
    {
        return $this->approvals->categoryAtHandOver($this->name($noDate), $locale);
    }
}
