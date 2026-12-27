<?php

declare(strict_types=1);

namespace App\Enum;

use Symfony\Component\Translation\TranslatableMessage;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A subscription's plan; what it allows is in the plan catalogue (sc-3928), never here. */
enum Plan: string
{
    case Free = 'free';
    case Solo = 'solo';
    case Agency = 'agency';
    case Enterprise = 'enterprise';

    public function name(): TranslatableMessage
    {
        return new TranslatableMessage('plan.name.' . $this->value, domain: 'plan');
    }

    public function label(TranslatorInterface $translator, ?string $locale = null): string
    {
        return $this->name()->trans($translator, $locale);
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
