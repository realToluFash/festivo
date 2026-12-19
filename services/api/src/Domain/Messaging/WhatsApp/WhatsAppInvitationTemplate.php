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
        #[Autowire(env: 'WHATSAPP_INVITATION_ANSWERS_TEMPLATE')]
        private string $answersName,
        #[Autowire(env: 'WHATSAPP_INVITATION_ANSWERS_NO_DATE_TEMPLATE')]
        private string $answersNoDateName,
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
        return [
            ...$this->approvals->categories($this->name($noDate)),
            ...$this->approvals->categories($this->answersName($noDate)),
        ];
    }

    /** @return array{name: string, category: ?WhatsAppCategory, answers: bool} */
    public function forGuest(bool $noDate, string $locale, bool $preview): array
    {
        $answers = $this->answersName($noDate);
        $name = $this->name($noDate);
        $category = $preview
            ? ($this->approvals->categories($answers)[$locale] ?? null)
            : $this->approvals->categoryAtHandOver($answers, $locale);

        if (null !== $category) {
            return ['name' => $answers, 'category' => $category, 'answers' => true];
        }

        return [
            'name' => $name,
            'category' => $preview
                ? ($this->approvals->categories($name)[$locale] ?? null)
                : $this->approvals->categoryAtHandOver($name, $locale),
            'answers' => false,
        ];
    }

    private function answersName(bool $noDate): string
    {
        return $noDate ? $this->answersNoDateName : $this->answersName;
    }
}
