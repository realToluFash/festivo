<?php

declare(strict_types=1);

namespace App\Domain\User\Registration;

use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class SignupAvailability
{
    public function __construct(
        #[Autowire('%env(bool:PADDLE_REVIEW_PREVIEW)%')]
        private bool $preview,
    ) {
    }

    public function isOpen(): bool
    {
        return !$this->preview;
    }

    public function requireOpen(): void
    {
        if (!$this->isOpen()) {
            throw new ApiException(ErrorCode::SignupClosed, 'registration.closed');
        }
    }
}
