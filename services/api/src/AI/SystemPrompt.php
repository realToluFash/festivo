<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Model\Ask;
use App\Enum\PromptSection;
use DateTimeZone;
use Locale;
use Psr\Clock\ClockInterface;

final readonly class SystemPrompt
{
    public function __construct(private ClockInterface $clock)
    {
    }

    /** @return array{cacheable: list<string>, perRequest: list<string>} */
    public function build(Ask $ask): array
    {
        $perRequest = [$this->language($ask->locale)];

        if (null !== $ask->resourceContext) {
            $perRequest[] = $ask->resourceContext;
        }

        return [
            'cacheable' => [$ask->context->systemPrompt(), $this->today()],
            'perRequest' => $perRequest,
        ];
    }

    private function today(): string
    {
        $today = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));

        return PromptSection::Today->filled(['date' => $today->format('l j F Y')]);
    }

    private function language(string $locale): string
    {
        $name = Locale::getDisplayLanguage($locale, 'en') ?: '';

        return PromptSection::Language->filled(['language' => '' === $name ? $locale : $name, 'locale' => $locale]);
    }
}
