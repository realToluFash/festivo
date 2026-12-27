<?php

declare(strict_types=1);

namespace App\Locale;

use Symfony\Contracts\Translation\TranslatorInterface;

/** Names a person whose account was deleted. What they did stays, holding an empty name where theirs was (sc-206806). */
final readonly class FormerMember
{
    public const string KEY = 'account.former_member';

    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /** Null stays null: it means the guest or Soirely, never somebody who left. */
    public function named(?string $name, ?string $locale = null): ?string
    {
        return '' === $name ? $this->name($locale) : $name;
    }

    public function name(?string $locale = null): string
    {
        return $this->translator->trans(self::KEY, locale: $locale);
    }
}
