<?php

declare(strict_types=1);

namespace App\Enum;

use Symfony\Contracts\Translation\TranslatorInterface;

/** A subscription's plan; what it allows is in the plan catalogue (sc-3928), never here. */
enum Plan: string
{
    case Free = 'free';
    case Solo = 'solo';
    case Agency = 'agency';
    case Enterprise = 'enterprise';

    public function label(TranslatorInterface $translator, ?string $locale = null): string
    {
        return $translator->trans('plan.name.' . $this->value, domain: 'plan', locale: $locale);
    }

    /** The cases are declared lowest first. */
    public function isBelow(self $other): bool
    {
        foreach (self::cases() as $plan) {
            if ($plan === $other) {
                return false;
            }

            if ($plan === $this) {
                return true;
            }
        }

        return false;
    }
}
