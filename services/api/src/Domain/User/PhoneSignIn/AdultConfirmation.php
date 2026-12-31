<?php

declare(strict_types=1);

namespace App\Domain\User\PhoneSignIn;

use App\Http\Exception\ApiException;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The 18-or-older confirmation each staff sign-in attempt gives before its code is sent (sc-206778). */
final readonly class AdultConfirmation
{
    public const string FIELD = 'adultConfirmed';

    public const string REQUIRED = 'adult_confirmation_required';

    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * Only a JSON true confirms, never a value coerced to one.
     *
     * @return list<array{propertyPath: string, message: string, code: string}>
     */
    public function violations(mixed $given): array
    {
        return true === $given ? [] : [[
            'propertyPath' => self::FIELD,
            'message' => $this->translator->trans('validation.adult_confirmation_required'),
            'code' => self::REQUIRED,
        ]];
    }

    public function require(mixed $given): void
    {
        $violations = $this->violations($given);

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }
    }
}
